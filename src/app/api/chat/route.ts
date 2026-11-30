import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getAuthUser, getTableSession } from "@/lib/server/auth";
import { checkAiQuota, generateWithAi } from "@/lib/server/ai";
import {
  buildSmartPlan,
  defaultState,
  detectOccasion,
  findMentionedProducts,
  isPerPersonBudget,
  normVi,
  parseBudget,
  parseBudgetDelta,
  parsePeople,
  patchPreferences,
  type MiaState,
} from "@/lib/server/mia-nlu";
import { SITE } from "@/lib/site";

async function getOrCreateChatSession(rid: number, gsid: string, tid: number | null, cid: number | null): Promise<string> {
  const existing = await db.one<{ id: string }>(
    "SELECT id FROM chat_sessions WHERE restaurant_id = $1 AND guest_session_id = $2 ORDER BY created_at DESC LIMIT 1",
    [rid, gsid],
  );
  if (existing) return existing.id;
  const id = `CHAT-${crypto.randomBytes(4).toString("hex")}`;
  await db.query("INSERT INTO chat_sessions(id,restaurant_id,table_id,customer_id,guest_session_id) VALUES($1,$2,$3,$4,$5)", [id, rid, tid, cid, gsid]);
  return id;
}

export async function GET(req: NextRequest) {
  const ts = getTableSession(req);
  const user = await getAuthUser(req);
  const sid = await getOrCreateChatSession(ts.rid, ts.gsid, ts.tid, user?.id ?? null);
  const messages = await db.query<any>("SELECT id, role, content, meta, created_at FROM chat_messages WHERE session_id = $1 ORDER BY id ASC", [sid]);
  const pendings = await db.query<any>("SELECT id, status FROM pending_actions WHERE session_id = $1", [sid]);
  const pendingStatus = Object.fromEntries(pendings.map((p) => [p.id, p.status]));
  const provider = process.env.GEMINI_API_KEY ? "gemini" : process.env.ANTHROPIC_API_KEY ? "claude" : "demo";
  return NextResponse.json({ messages, pendingStatus, provider });
}

export async function DELETE(req: NextRequest) {
  const ts = getTableSession(req);
  const s = await db.one<{ id: string }>("SELECT id FROM chat_sessions WHERE restaurant_id = $1 AND guest_session_id = $2 ORDER BY created_at DESC LIMIT 1", [ts.rid, ts.gsid]);
  if (s) {
    await db.query("DELETE FROM pending_actions WHERE session_id = $1", [s.id]);
    await db.query("DELETE FROM chat_messages WHERE session_id = $1", [s.id]);
  }
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const ts = getTableSession(req);
  const user = await getAuthUser(req);
  const { message, lang = "vi" } = await req.json().catch(() => ({}));
  const text = String(message || "").trim().slice(0, 1000);
  if (!text) return NextResponse.json({ error: "empty" }, { status: 400 });

  const sid = await getOrCreateChatSession(ts.rid, ts.gsid, ts.tid, user?.id ?? null);
  const history = await db.query<any>("SELECT role, content, meta FROM chat_messages WHERE session_id = $1 ORDER BY id DESC LIMIT 8", [sid]);
  await db.query("INSERT INTO chat_messages(session_id,role,content) VALUES($1,'user',$2)", [sid, text]);

  // Restore multi-turn state from last assistant reply
  const lastAssistant = history.find((m) => m.role === "assistant" && m.meta?.state);
  const state: MiaState = lastAssistant?.meta?.state
    ? { ...defaultState(), ...lastAssistant.meta.state, prefs: { ...defaultState().prefs, ...(lastAssistant.meta.state.prefs ?? {}) } }
    : defaultState();

  const quota = await checkAiQuota(ts.rid);
  const n = normVi(text);
  const isEn = lang === "en" && !/[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i.test(text);

  // Load live available products + cost_price internally ONLY for smart margin-aware ranking (never sent to client!)
  const allProducts = await db.query<any>(
    `SELECT id, slug, name, name_en, description, description_en, price, image_url, ingredients, allergens,
            spicy_level, is_vegetarian, is_available, is_best_seller, is_recommended, popularity, protein, kind, serves, cost_price
     FROM products WHERE restaurant_id = $1 ORDER BY popularity DESC`,
    [ts.rid],
  );
  const availableProds = allProducts.filter((p) => p.is_available);
  const sanitizeCard = (p: any, upsell = true) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    name_en: p.name_en,
    price: p.price,
    image_url: p.image_url,
    spicy_level: p.spicy_level,
    is_vegetarian: p.is_vegetarian,
    is_available: p.is_available,
    ...(upsell ? { is_ai_upsell: true } : {}),
  });

  const promos = await db.query<any>(
    `SELECT name, name_en, code, discount_type, discount_value, min_order
     FROM promotions WHERE restaurant_id = $1 AND is_active = true AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE`,
    [ts.rid],
  );

  // 1. Parse natural language entities & update multi-turn state
  const ppl = parsePeople(text);
  if (ppl) {
    state.people = ppl.people;
    state.kids = ppl.kids;
  }
  const bDelta = parseBudgetDelta(text);
  if (bDelta != null && state.budget) {
    state.budget = Math.max(100_000, state.budget + bDelta);
  } else {
    const bAbs = parseBudget(text);
    if (bAbs != null) {
      const mult = isPerPersonBudget(text) ? Math.max(1, state.people ?? 1) : 1;
      state.budget = bAbs * mult;
    }
  }
  const occ = detectOccasion(text);
  if (occ) state.occasion = occ;
  state.prefs = patchPreferences(text, state.prefs);

  const mentioned = findMentionedProducts(text, availableProds);
  const wantsAddToCart = /\b(them|dat|goi|order|cho minh|lay|add|put)\b.*\b(vao gio|cart|cho toi|nhe|giup)\b/.test(n) && mentioned.length > 0;
  const wantsExcludeDish = /\b(bo|bot|khong lay|thay|doi|skip|remove)\b/.test(n) && mentioned.length > 0;
  if (wantsExcludeDish) {
    for (const m of mentioned) {
      if (!state.prefs.excludeIds.includes(m.id)) state.prefs.excludeIds.push(m.id);
      state.prefs.mustInclude = state.prefs.mustInclude.filter((id) => id !== m.id);
    }
  } else if (mentioned.length > 0 && /\b(them|co|gom|muon an|thich|lay)\b/.test(n)) {
    for (const m of mentioned) {
      if (!state.prefs.mustInclude.includes(m.id)) state.prefs.mustInclude.push(m.id);
    }
  }

  if (mentioned.length > 0) state.focus = mentioned.map((m) => m.id);

  const upsellCandidates = availableProds.filter((p) => ["tra-dao", "bap-pho-mai", "kem-dua", "ba-chi-bo-my"].includes(p.slug));
  const meta: Record<string, any> = {
    quick: isEn
      ? ["4 people, 600k", "Non-spicy dishes", "Popular combos", "Call staff"]
      : ["4 người, 600k", "Đi với trẻ nhỏ không cay", "Trời mưa ăn gì ấm?", "Gọi nhân viên"],
  };
  let fallback = "";

  // 2. Intent routing in natural priority order
  const isGreeting = /^(chao|hi|hello|alo|xin chao|hey|mia oi|ban oi|good morning|good evening)\b/.test(n) && n.split(" ").length <= 5;
  const isThanks = /\b(cam on|thank|thanks|ok nhe|tuyet voi|ngon qua|tot qua)\b/.test(n) && n.split(" ").length <= 6;
  const isServiceReq = /\b(nhan vien|ho tro|thay vi|them than|lay nuoc|them chen|them dua|tinh tien|thanh toan|bill|staff|grill|charcoal|water|utensils|help)\b/.test(n);
  const isPromoAsk = /\b(khuyen mai|uu dai|giam gia|voucher|coupon|ma giam|promo|discount)\b/.test(n) && !state.budget && !ppl;
  const isFaqAsk = /\b(gio mo cua|may gio|dia chi|o dau|so dien thoai|hotline|lien he|open|hours|address|location|phone)\b/.test(n);
  const isCheapestAsk = /\b(re nhat|gia re|thap nhat|cheapest|lowest price)\b/.test(n) && !ppl && !state.budget;
  const isDishQuestion = mentioned.length > 0 && !wantsAddToCart && !ppl && !state.budget && /\b(gia|bao nhieu|thanh phan|gom gi|co gi|cay khong|co ngon|la gi|chi tiet|price|ingredients|spicy|what is)\b/.test(n);
  const isBrowseCategory = /\b(nhung loai|nhung mon|co gi|menu|thuc don|do uong|trang mieng|hai san|lau gi|nuong gi|combo)\b/.test(n) && !ppl && !state.budget && !occ;

  const hasPlanningCue =
    !!ppl ||
    !!parseBudget(text) ||
    bDelta != null ||
    !!occ ||
    /\b(tu van|goi y|de xuat|len set|chon mon|an gi|di an|nen an|budget|recommend|suggest|plan)\b/.test(n) ||
    (state.budget != null && (wantsExcludeDish || /\b(cay|chay|bo|heo|ga|hai san|lau|nuong|re hon|tang|bot|them|doi)\b/.test(n)));

  if (isServiceReq) {
    const reqType = /vi|grill/.test(n) ? "grill_replacement" : /than|charcoal/.test(n) ? "charcoal" : /nuoc|water/.test(n) ? "water" : /chen|dua|bat|utensil/.test(n) ? "utensils" : /bill|tinh tien|thanh toan/.test(n) ? "bill" : "staff";
    if (ts.tid) {
      const actionId = `ACT-${crypto.randomBytes(4).toString("hex")}`;
      const viLabels: Record<string, string> = {
        grill_replacement: "Thay vỉ nướng mới",
        charcoal: "Thêm than / chỉnh bếp",
        water: "Thêm nước uống",
        utensils: "Thêm chén đũa",
        bill: "Yêu cầu thanh toán",
        staff: "Gọi nhân viên hỗ trợ",
      };
      await db.query("INSERT INTO pending_actions(id,session_id,action_type,payload) VALUES($1,$2,'service_request',$3::jsonb)", [actionId, sid, JSON.stringify({ type: reqType })]);
      meta.pending = [{ id: actionId, summary: { vi: `Gửi yêu cầu: ${viLabels[reqType]}`, en: `Service request: ${reqType}` } }];
      fallback = isEn
        ? "I've prepared this table request for you. Tap **Confirm** below and staff will be right over!"
        : `Mình hiểu rồi! Mình đã soạn sẵn yêu cầu **${viLabels[reqType]}** cho bàn của bạn — bạn bấm **Xác nhận** bên dưới để nhân viên ra hỗ trợ ngay nhé.`;
    } else {
      fallback = isEn
        ? "Please tap **Choose table** on the top bar first so I know which table to send staff to!"
        : "Bạn hãy bấm nút **Chọn bàn** ở thanh trên cùng trước để mình gửi nhân viên đến đúng bàn của bạn nhé!";
    }
  } else if (wantsAddToCart) {
    const qtyM = n.match(/(\d+)\s*(?:phan|dia|noi|ly|lon|chai|suat)?/);
    const qty = qtyM ? Math.min(10, Math.max(1, Number(qtyM[1]))) : 1;
    const actionId = `ACT-${crypto.randomBytes(4).toString("hex")}`;
    const items = mentioned.slice(0, 3).map((m) => ({ productId: m.id, quantity: qty }));
    const total = mentioned.slice(0, 3).reduce((s, m) => s + m.price * qty, 0);
    await db.query("INSERT INTO pending_actions(id,session_id,action_type,payload) VALUES($1,$2,'add_to_cart',$3::jsonb)", [actionId, sid, JSON.stringify({ items })]);
    meta.pending = [{ id: actionId, total, summary: { vi: `Thêm vào giỏ: ${mentioned.slice(0, 3).map((m) => `${qty}× ${m.name}`).join(", ")}`, en: `Add to cart: ${mentioned.slice(0, 3).map((m) => `${qty}× ${m.name_en}`).join(", ")}` } }];
    meta.cards = mentioned.slice(0, 2).map((p) => sanitizeCard(p, true));
    fallback = isEn
      ? `Sure! Tap **Confirm** below to add **${mentioned[0].name_en}** to your cart.`
      : `Ok bạn nhé! Mình đã chuẩn bị sẵn **${mentioned.slice(0, 3).map((m) => `${qty}× ${m.name}`).join(", ")}** — bạn bấm **Xác nhận** để thêm vào giỏ hàng nhé.`;
  } else if (isGreeting) {
    fallback = isEn
      ? "Hi there! I'm Mia 👋 Tell me how you feel like dining today (e.g., *2 people, no spicy, ~500k* or *rainy day cozy hotpot*), and I'll tailor a menu just for you."
      : "Chào bạn! Mình là **Mia** 👋 Bạn cứ trò chuyện tự nhiên với mình nhé — ví dụ: *\"Trời mưa đi 2 người muốn ăn ấm bụng tầm 500k\"*, *\"Gia đình có trẻ nhỏ không ăn cay\"*, hay *\"Món nào đang bán chạy?\"*, mình sẽ gợi ý thực đơn chuẩn gu cho bạn!";
  } else if (isThanks) {
    fallback = isEn
      ? "You're very welcome! Let me know anytime if you want to adjust the dishes or call staff."
      : "Không có gì ạ! Chúc bạn và mọi người dùng bữa thật ngon miệng tại Lửa Hồng 🔥 Cần thêm đồ uống, đổi món hay gọi nhân viên cứ nhắn Mia nhé!";
  } else if (isDishQuestion) {
    const p = mentioned[0];
    meta.cards = mentioned.slice(0, 2).map((x) => sanitizeCard(x, true));
    const pairDrink = upsellCandidates.find((u) => u.slug === "tra-dao");
    if (pairDrink && p.id !== pairDrink.id) meta.cards.push(sanitizeCard(pairDrink, true));
    fallback = isEn
      ? `**${p.name_en}** is **${p.price.toLocaleString("vi-VN")}₫**.\n• Description: ${p.description_en || p.description}\n• Ingredients: ${p.ingredients}${p.allergens ? `\n• Allergens: ${p.allergens}` : ""}\n• Spice level: ${p.spicy_level}/3`
      : `**${p.name}** có giá **${p.price.toLocaleString("vi-VN")}₫**:\n• Mô tả: ${p.description}\n• Thành phần: ${p.ingredients}${p.allergens ? `\n• Lưu ý dị ứng: ${p.allergens}` : ""}\n• Độ cay: ${p.spicy_level === 0 ? "Không cay" : `Mức ${p.spicy_level}/3`}\n\n💡 Món này ăn kèm **Trà đào cam sả** giải ngấy rất hợp vị đó ạ!`;
  } else if (isFaqAsk) {
    fallback = isEn
      ? `📍 **${SITE.name} — ${SITE.tagline}**\n• Address: ${SITE.address}\n• Opening hours: ${SITE.hours} daily\n• Hotline: ${SITE.phone}`
      : `📍 **Thông tin nhà hàng ${SITE.name}:**\n• Địa chỉ: **${SITE.address}**\n• Giờ mở cửa: **${SITE.hours}** hàng ngày\n• Hotline đặt bàn: **${SITE.phone}**\n\nBạn muốn mình gợi ý món ngon theo số người và ngân sách hôm nay không?`;
  } else if (isCheapestAsk) {
    const cheap = availableProds.filter((p) => p.kind !== "drink").slice().sort((a, b) => a.price - b.price).slice(0, 4);
    meta.cards = cheap.map((p) => sanitizeCard(p, true));
    fallback = isEn
      ? "Here are our most budget-friendly dishes currently available!"
      : `Đây là những món ăn có giá mềm nhất đang còn hàng tại bếp (chỉ từ **${cheap[0]?.price.toLocaleString("vi-VN")}₫**) 👇`;
  } else if (isPromoAsk) {
    meta.cards = availableProds.filter((p) => p.kind === "combo").slice(0, 2).map((c) => sanitizeCard(c, true));
    fallback = promos.length
      ? `🎁 **Ưu đãi đang áp dụng hôm nay tại Lửa Hồng:**\n${promos.map((p) => `• **${p.name}**${p.code ? ` (Mã: \`${p.code}\`)` : " (Tự động giảm khi đặt đơn)"} — áp dụng đơn từ ${Number(p.min_order).toLocaleString("vi-VN")}₫.`).join("\n")}\n\nBạn muốn mình gợi ý một set vừa đủ ngưỡng để được giảm giá luôn không?`
      : "Hiện quán có các Combo tiết kiệm rất hời so với gọi lẻ, bạn xem thử bên dưới nhé!";
  } else if (hasPlanningCue) {
    const effectivePeople = state.people ?? (occ === "date" ? 2 : occ === "family" ? 4 : 4);
    const effectiveBudget =
      state.budget ??
      (occ === "budget_friendly" ? effectivePeople * 140_000 : occ === "date" ? 480_000 : effectivePeople * 180_000);
    state.people = effectivePeople;
    state.budget = effectiveBudget;

    const plan = buildSmartPlan(availableProds, {
      people: effectivePeople,
      budget: effectiveBudget,
      prefs: state.prefs,
      occasion: occ || state.occasion,
    });
    meta.plan = plan;
    const pairing = upsellCandidates.find((u) => !plan.plans[0]?.items.some((i) => i.productId === u.id));
    if (pairing) meta.cards = [sanitizeCard(pairing, true)];

    const constraints: string[] = [];
    if (state.prefs.noSpicy) constraints.push("không cay");
    if (state.prefs.vegetarian) constraints.push("ăn chay");
    if (state.prefs.excludeProteins.length) constraints.push(`tránh ${state.prefs.excludeProteins.join(", ")}`);
    if (state.prefs.mode === "hotpot") constraints.push("chỉ dùng lẩu");
    if (state.prefs.mode === "bbq") constraints.push("chỉ dùng nướng");

    const occIntro: Record<string, string> = {
      rainy: "Trời mưa se lạnh thế này làm một nồi lẩu nghi ngút khói kèm thịt nướng xèo xèo là hết sảy luôn ạ! 🍲🔥",
      date: "Đi hẹn hò 2 người thì gọn gàng, tinh tế mà vẫn đủ vị lẩu nướng + đồ uống mát lạnh là chuẩn nhất 💕",
      drinks: "Kèo lai rai cùng anh em thì Mia ưu tiên các món nướng đậm đà bắt mồi kèm đồ uống lạnh nhé 🍻",
      family: "Đi cùng gia đình Mia đã chọn vị thanh nhẹ, ít/không cay để cả nhà từ bé đến lớn đều ăn ngon miệng ạ 👨‍👩‍👧‍👦",
      budget_friendly: "Mia đã tối ưu khẩu phần vừa no nê vừa tiết kiệm nhất trong tầm giá cho nhóm mình rồi đây ạ!",
      healthy: "Mia ưu tiên các món ít dầu mỡ, nhiều rau nấm và lẩu thanh ngọt cho bạn nhé 🥗",
    };

    const firstPlan = plan.plans[0];
    if (!firstPlan || firstPlan.items.length === 0) {
      const minSuggested = Math.max(220000, effectivePeople * 120000);
      fallback = isEn
        ? `With **${effectiveBudget.toLocaleString("vi-VN")}₫** for **${effectivePeople} guests**, it's below our minimum dish combinations. Suggested budget starts around **${minSuggested.toLocaleString("vi-VN")}₫**, or check our à la carte sides below!`
        : `Với ngân sách **${effectiveBudget.toLocaleString("vi-VN")}₫** cho **${effectivePeople} người** hiện hơi thấp so với các set lẩu/nướng tại quán (gợi ý tối thiểu từ **${minSuggested.toLocaleString("vi-VN")}₫**). Bạn có thể tăng nhẹ ngân sách hoặc xem các món lẻ giá tốt bên dưới nhé!`;
      meta.cards = availableProds.filter((p) => p.price <= effectiveBudget).slice(0, 4).map((p) => sanitizeCard(p, true));
      delete meta.plan;
    } else {
      const intro = (occ && occIntro[occ]) || `Mình đã thiết kế thực đơn cho **${effectivePeople} người** trong tầm **${effectiveBudget.toLocaleString("vi-VN")}₫**${constraints.length ? ` (${constraints.join(", ")})` : ""}:`;
      const promoNote = promos[0] && effectiveBudget >= Number(promos[0].min_order) ? `\n🎁 Đơn này đạt ngưỡng **${promos[0].name}** khi thanh toán đó ạ!` : "";

      fallback = isEn
        ? `Here are tailored options for **${effectivePeople} guests** within **${effectiveBudget.toLocaleString("vi-VN")}₫**! You can tap **"Add this plan to cart"** or tell me what to tweak (e.g. *less spicy*, *add 100k*, *no seafood*).`
        : `${intro}${promoNote}\n\nBạn xem ${plan.plans.length} phương án bên dưới và bấm **"Thêm phương án này vào giỏ"**, hoặc nhắn tự nhiên cho mình nếu muốn đổi món (vd: *"bớt cay"*, *"tăng thêm 100k"*, *"chỉ ăn lẩu thôi"*).`;
    }

    meta.reasoning = {
      steps: [
        `Nhận diện ngữ cảnh: ${effectivePeople} khách${occ ? ` · dịp "${occ}"` : ""}${constraints.length ? ` · ràng buộc: ${constraints.join(", ")}` : ""}`,
        `Lọc từ ${availableProds.length} món còn hàng tại bếp (tự động ẩn món hết & lọc chất gây dị ứng)`,
        firstPlan && firstPlan.items.length > 0
          ? `Kiểm chứng giá trực tiếp từ CSDL: Phương án 1 = ${firstPlan.total.toLocaleString("vi-VN")}₫ ≤ ${effectiveBudget.toLocaleString("vi-VN")}₫`
          : `Kiểm tra ngưỡng tối thiểu từ giá món thật`,
      ],
    };

    meta.quick = ["Bớt cay / Không cay", "Tăng thêm 150k", "Chỉ ăn lẩu thôi", "Thêm đồ uống giải ngấy"];
  } else if (isBrowseCategory || mentioned.length > 0) {
    let subset = availableProds;
    if (/lau|hotpot/.test(n)) subset = availableProds.filter((p) => p.kind === "hotpot");
    else if (/nuong|bbq/.test(n)) subset = availableProds.filter((p) => p.kind === "meat" || p.kind === "seafood");
    else if (/combo|set/.test(n)) subset = availableProds.filter((p) => p.kind === "combo");
    else if (/uong|tra|bia|nuoc|drink/.test(n)) subset = availableProds.filter((p) => p.kind === "drink");
    else if (/trang mieng|kem|flan|ngot/.test(n)) subset = availableProds.filter((p) => p.kind === "dessert");
    else if (mentioned.length) subset = mentioned;
    else subset = availableProds.filter((p) => p.is_best_seller);

    meta.cards = subset.slice(0, 4).map((p) => sanitizeCard(p, true));
    fallback = isEn
      ? "Here are the best matching dishes currently available in our kitchen!"
      : `Đây là những món phù hợp nhất đang sẵn sàng phục vụ tại bếp! Bạn cứ bấm xem chi tiết hoặc cho Mia biết **đi mấy người & tầm giá mong muốn** để Mia lên set trọn gói cho nhé.`;
  } else {
    meta.cards = availableProds.filter((p) => p.is_best_seller).slice(0, 4).map((p) => sanitizeCard(p, true));
    fallback = isEn
      ? "I'd love to help! Tell me your group size, budget, or cravings (e.g. *2 people around 500k*, *non-spicy*, *grill only*), or check out our top picks below."
      : `Mia nghe đây ạ! Để gợi ý chuẩn gu nhất, bạn chỉ cần nhắn tự nhiên kiểu như:\n• *"Nhóm mình 4 người, ngân sách tầm 700k"*\n• *"Đi 2 người, trời mưa muốn ăn ấm bụng, không cay"*\n• *"Dị ứng hải sản, chỉ thích ăn thịt nướng"*\n\nTrong lúc chờ bạn chọn, đây là **4 món Best-Seller** được gọi nhiều nhất hôm nay 👇`;
  }

  meta.state = state;

  let replyText = fallback;
  let usedProvider: string = "demo";
  if (quota.allowed && (process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY)) {
    const recentDialogue = history
      .slice(0, 6)
      .reverse()
      .map((m) => `${m.role === "user" ? "Khách" : "Mia"}: ${m.content}`)
      .join("\n");
    const ai = await generateWithAi({
      systemPrompt: `Bạn là Mia — Trợ lý ẩm thực thân thiện, hiểu tâm lý khách hàng tại nhà hàng Lửa Hồng Hotpot & BBQ.
NHIỆM VỤ: Trả lời tự nhiên bằng ${isEn ? "English" : "Tiếng Việt"}, ngắn gọn (3-5 câu), thấu hiểu ngữ cảnh (trời mưa, hẹn hò, gia đình, trẻ em, dị ứng, ngân sách) và khéo léo giới thiệu các món có sẵn bên dưới (KHÔNG BAO GIỜ bịa món ngoài menu hay tự bịa giá).
Menu hiện có: ${availableProds.slice(0, 18).map((p) => `${p.name} (${p.price.toLocaleString("vi-VN")}đ${p.spicy_level ? `, cay ${p.spicy_level}/3` : ""}${p.allergens ? `, dị ứng: ${p.allergens}` : ""})`).join(" | ")}.`,
      userPrompt: `Lịch sử gần đây:\n${recentDialogue}\nKhách vừa nhắn: "${text}"\nHệ thống đã tính sẵn gợi ý chính xác bên dưới giao diện: ${fallback}\nHãy viết lại câu trả lời tự nhiên, ấm áp và sát ý khách nhất.`,
      fallbackText: fallback,
      restaurantId: ts.rid,
      userId: user?.id ?? null,
      toolName: "mia_upsell",
    });
    replyText = ai.text;
    usedProvider = ai.provider;
  }

  const saved = await db.one<any>(
    "INSERT INTO chat_messages(session_id,role,content,meta) VALUES($1,'assistant',$2,$3::jsonb) RETURNING id, role, content, meta, created_at",
    [sid, replyText, JSON.stringify(meta)],
  );

  return NextResponse.json({ message: saved, provider: usedProvider });
}

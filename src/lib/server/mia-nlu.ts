// Natural Language Understanding & Multi-Turn Dialogue Engine for Mia (Vietnamese & English).
// Understands free-form conversational requests, Vietnamese number words, group occasions,
// dietary/allergy constraints, follow-up modifications, dish Q&A, and smart high-margin upsells.

export interface MiaPrefs {
  mode?: "hotpot" | "bbq" | "both";
  noSpicy?: boolean;
  vegetarian?: boolean;
  excludeProteins: string[];
  preferProteins: string[];
  excludeIds: number[];
  mustInclude: number[];
  lightMeal?: boolean;
}

export interface MiaState {
  budget?: number;
  people?: number;
  kids?: number;
  planIdx?: number;
  prefs: MiaPrefs;
  awaiting?: "people" | "budget";
  focus?: number[];
  occasion?: string;
}

export function defaultState(): MiaState {
  return {
    prefs: {
      excludeProteins: [],
      preferProteins: [],
      excludeIds: [],
      mustInclude: [],
    },
  };
}

export function normVi(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9.,+\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const VI_NUMS: Record<string, number> = {
  mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function parseWordOrDigit(tok: string): number | null {
  if (/^\d+$/.test(tok)) return Number(tok);
  return VI_NUMS[tok] ?? null;
}

export function isPerPersonBudget(raw: string): boolean {
  const n = normVi(raw);
  return /\b(moi nguoi|1 nguoi|mot nguoi|dau nguoi|\/nguoi|\/ng|\/khach|per person|per guest|each|\/pax)\b/.test(n);
}

// Handles: "600k", "600 nghìn", "nửa triệu", "1tr2", "1.5 củ", "ba trăm rưỡi", "năm trăm ngàn", "600.000", "tầm 500"
export function parseBudget(raw: string): number | null {
  const n = normVi(raw).replace(/(\d),(\d{3})\b/g, "$1$2");

  if (/\b(nua trieu|nua cu|half a million)\b/.test(n)) return 500000;
  if (/\b(mot trieu|1 trieu|1 cu|mot cu)\b/.test(n)) {
    const extra = n.match(/\b(?:mot|1)\s*(?:trieu|cu)\s*(ruoi|hai|ba|bon|nam|sau|bay|tam|chin|\d)\b/);
    if (extra) {
      const d = extra[1] === "ruoi" ? 5 : parseWordOrDigit(extra[1]) ?? 0;
      return 1_000_000 + d * 100_000;
    }
    return 1_000_000;
  }

  // Spoken Vietnamese hundreds: "năm trăm nghìn", "ba trăm rưỡi", "bốn trăm k", "tám trăm"
  const spoken = n.match(/\b(mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)\s*tram\s*(ruoi|nghin|ngan|k)?\b/);
  if (spoken) {
    const base = (VI_NUMS[spoken[1]] ?? 0) * 100_000;
    const half = spoken[2] === "ruoi" || /\btram ruoi\b/.test(n) ? 50_000 : 0;
    if (base > 0) return base + half;
  }

  // "1tr2", "1 tr 5", "2cu5"
  const trSplit = n.match(/(\d+)\s*(?:tr|trieu|cu)\s*(\d{1,3})\b/);
  if (trSplit) {
    const frac = Number(trSplit[2].padEnd(3, "0").slice(0, 3));
    return Number(trSplit[1]) * 1_000_000 + frac * 1000;
  }

  const trDec = n.match(/(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu|million)\b/);
  if (trDec) return Math.round(Number(trDec[1].replace(",", ".")) * 1_000_000);

  const kMatch = n.match(/(\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan|thousand)\b/);
  if (kMatch) return Math.round(Number(kMatch[1].replace(",", ".")) * 1000);

  const fullMatch = n.match(/(\d{1,3}(?:[.]\d{3})+|\d{5,})(?:\s*(?:d|vnd|dong))?\b/);
  if (fullMatch) return Number(fullMatch[1].replace(/\./g, ""));

  const bare = n.match(/\b(?:ngan sach|budget|tam|khoang|co|toi da|duoi|quanh)\s*(?:la|khoang|tam)?\s*(\d{3,4})\b(?!\s*(?:nguoi|ng|dua|khach|pax|people))/);
  if (bare && Number(bare[1]) >= 100) return Number(bare[1]) * 1000;

  return null;
}

export function parseBudgetDelta(raw: string): number | null {
  const n = normVi(raw);
  if (/\b(len|thanh|to)\s+\d/.test(n)) return null;
  const m = n.match(/\b(them|tang|cong|bot|giam|tru|add|plus|less|minus)\s+(?:them|di|khoang|nua)?\s*(\d[\d.,]*\s*(?:k|nghin|ngan|tr|trieu|cu)?)/);
  if (!m) return null;
  const amt = parseBudget(m[2]);
  if (!amt || amt < 10_000) return null;
  return /^(bot|giam|tru|less|minus)/.test(m[1]) ? -amt : amt;
}

export function parsePeople(raw: string): { people: number; kids: number } | null {
  const n = normVi(raw);
  const wordKeys = Object.keys(VI_NUMS).join("|");

  if (/\b(cap doi|couple|hai vo chong|2 vo chong|vo chong|hen ho|ban gai|ban trai|nguoi yeu|hai dua|2 dua)\b/.test(n)) {
    return { people: 2, kids: 0 };
  }
  if (/\b(mot minh|1 minh|alone|just me|di an mot minh)\b/.test(n)) {
    return { people: 1, kids: 0 };
  }

  const kidM = n.match(new RegExp(`(\\d+|${wordKeys})\\s*(?:tre em|tre con|be|chau|nho|kids?|children)\\b`));
  const adultM = n.match(new RegExp(`(\\d+|${wordKeys})\\s*(?:nguoi lon|adults?)\\b`));
  if (kidM && adultM) {
    const a = parseWordOrDigit(adultM[1]) ?? 0;
    const k = parseWordOrDigit(kidM[1]) ?? 0;
    if (a > 0) return { people: Math.min(30, a + k), kids: k };
  }

  const m = n.match(new RegExp(`(\\d+|${wordKeys})\\s*(?:nguoi|ng|dua|khach|ban|thanh vien|pax|people|persons?|guests?)\\b`));
  if (m) {
    const p = parseWordOrDigit(m[1]);
    if (p && p >= 1) {
      const k = kidM ? parseWordOrDigit(kidM[1]) ?? 0 : /\b(co tre|tre em|con nho|be)\b/.test(n) ? 1 : 0;
      return { people: Math.min(30, p), kids: Math.min(p, k) };
    }
  }

  const grp = n.match(new RegExp(`(?:nhom|tui minh|chung minh|bon minh|gia dinh|party of|group of|for)\\s*(?:co)?\\s*(\\d+|${wordKeys})\\b`));
  if (grp) {
    const p = parseWordOrDigit(grp[1]);
    if (p && p >= 1) return { people: Math.min(30, p), kids: /\b(tre|be|nho)\b/.test(n) ? 1 : 0 };
  }

  return null;
}

export function detectOccasion(raw: string): string | undefined {
  const n = normVi(raw);
  if (/\b(mua|lanh|am bung|gio|troi mat|se lanh|rain|cold)\b/.test(n)) return "rainy";
  if (/\b(nhau|lai rai|bia|ban nhieu|anh em|chieu nay uong)\b/.test(n)) return "drinks";
  if (/\b(hen ho|ban gai|ban trai|nguoi yeu|vo chong|lang man|date)\b/.test(n)) return "date";
  if (/\b(sinh nhat|tiec|lien hoan|birthday|party|ky niem)\b/.test(n)) return "party";
  if (/\b(gia dinh|bo me|ong ba|tre em|con nho|family)\b/.test(n)) return "family";
  if (/\b(sinh vien|tiet kiem|re|binh dan|ngon bo re|student|cheap)\b/.test(n)) return "budget_friendly";
  if (/\b(giam can|it dau mo|it beo|thanh dam|healthy|eat clean|diet)\b/.test(n)) return "healthy";
  return undefined;
}

const SLUG_ALIASES: Record<string, string[]> = {
  "lau-bo": ["lau bo", "beef hotpot"],
  "lau-hai-san": ["lau hai san", "seafood hotpot"],
  "lau-nam": ["lau nam", "mushroom hotpot"],
  "lau-cay": ["lau cay", "tu xuyen", "sichuan"],
  "lau-kim-chi": ["lau kim chi", "lau kimchi", "kimchi hotpot"],
  "lau-tom-yum": ["lau tom yum", "lau thai", "tom yum"],
  "ba-chi-bo-my": ["ba chi bo", "ba roi bo", "ba chi bo my", "beef belly"],
  "bo-bulgogi": ["bulgogi", "bo bulgogi"],
  "ba-chi-heo": ["ba chi heo", "ba roi heo", "ba chi lon", "pork belly"],
  "suon-bo": ["suon bo", "galbi", "short ribs"],
  "nam-bo": ["nam bo", "brisket"],
  "dui-ga": ["dui ga", "ga nuong", "chicken"],
  "tom-nuong": ["tom nuong", "tom su", "shrimp", "prawn"],
  "muc-nuong": ["muc nuong", "muc ong", "squid"],
  "bach-tuoc": ["bach tuoc", "octopus"],
  kimchi: ["kim chi", "kimchi"],
  "khoai-tay-chien": ["khoai tay chien", "khoai chien", "fries"],
  "com-chien-kim-chi": ["com chien", "fried rice"],
  "com-nam": ["com nam", "rice ball"],
  salad: ["salad", "xa lach"],
  "bap-pho-mai": ["bap pho mai", "bap phomai", "cheese corn"],
  "trung-hap": ["trung hap", "steamed egg"],
  "rau-nam": ["rau nam", "rau", "nam", "veggies"],
  coca: ["coca", "coke", "coca cola"],
  sprite: ["sprite"],
  "nuoc-cam": ["nuoc cam", "cam ep", "orange juice"],
  "tra-dao": ["tra dao", "peach tea"],
  "tra-hoa-cuc": ["tra hoa cuc", "tra cuc", "chamomile"],
  "bia-tiger": ["tiger", "bia tiger"],
  "bia-heineken": ["heineken", "ken"],
  "kem-dua": ["kem dua", "kem", "ice cream"],
  "banh-flan": ["banh flan", "flan"],
};

export function findMentionedProducts<T extends { id: number; slug: string; name: string; name_en: string }>(
  raw: string,
  products: T[],
): T[] {
  const n = ` ${normVi(raw)} `;
  const hits: { idx: number; len: number; prod: T }[] = [];
  for (const p of products) {
    const keys = [normVi(p.name), normVi(p.name_en), ...(SLUG_ALIASES[p.slug] ?? [])];
    for (const k of keys) {
      if (k.length < 3) continue;
      const pos = n.indexOf(` ${k} `);
      if (pos !== -1) {
        hits.push({ idx: pos, len: k.length, prod: p });
        break;
      }
    }
  }
  hits.sort((a, b) => b.len - a.len || a.idx - b.idx);
  const out: T[] = [];
  for (const h of hits) {
    if (!out.some((x) => x.id === h.prod.id)) out.push(h.prod);
  }
  return out;
}

export function patchPreferences(raw: string, prev: MiaPrefs): MiaPrefs {
  const n = ` ${normVi(raw)} `;
  const next: MiaPrefs = {
    ...prev,
    excludeProteins: [...prev.excludeProteins],
    preferProteins: [...prev.preferProteins],
    excludeIds: [...prev.excludeIds],
    mustInclude: [...prev.mustInclude],
  };

  if (/\b(khong|ko|k|it|chang|bo|tranh|no|non|mild|without)\s*(an\s*)?(duoc\s*)?(cay|spicy|ot)\b|\b(co tre|tre em|tre con)\b/.test(n)) {
    next.noSpicy = true;
  } else if (/\b(thich cay|an cay|cay nhieu|them cay|spicy is fine|love spicy)\b/.test(n)) {
    next.noSpicy = false;
  }

  if (/\b(an chay|mon chay|do chay|chay thoi|vegetarian|vegan)\b/.test(n) && !/\b(khong an chay|ko an chay)\b/.test(n)) {
    next.vegetarian = true;
  } else if (/\b(an man|khong an chay|ko an chay)\b/.test(n)) {
    next.vegetarian = false;
  }

  if (/\b(chi|moi|toan|only|just)\s*(an\s*)?(lau|hotpot)\b/.test(n)) next.mode = "hotpot";
  else if (/\b(chi|moi|toan|only|just)\s*(an\s*)?(nuong|bbq|grill)\b/.test(n)) next.mode = "bbq";
  else if (/\b(ca lau.*nuong|lau va nuong|lau lan nuong|both)\b/.test(n)) next.mode = "both";

  if (/\b(giam can|it dau mo|thanh dam|healthy|eat clean|diet)\b/.test(n)) {
    next.lightMeal = true;
  }

  const proteins: [string, string][] = [
    ["seafood", "hai san|tom|muc|bach tuoc|ngheu|ca|seafood|shrimp|squid|octopus"],
    ["beef", "bo|thit bo|beef"],
    ["pork", "heo|lon|thit heo|pork"],
    ["chicken", "ga|dui ga|chicken"],
  ];
  const NEG = "khong an|ko an|k an|khong thich|ko thich|khong lay|di ung|tranh|bo|bot|khong dung|no|without|skip|remove|allergic to|dont eat";
  const POS = "thich|muon|uu tien|them|an nhieu|prefer|love|want|more|extra";

  for (const [key, words] of proteins) {
    if (!new RegExp(`\\b(?:${words})\\b`).test(n)) continue;
    if (new RegExp(`\\b(?:${NEG})\\s+(?:an\\s+|mon\\s+|cac mon\\s+)?(?:${words})\\b`).test(n)) {
      if (!next.excludeProteins.includes(key)) next.excludeProteins.push(key);
      next.preferProteins = next.preferProteins.filter((x) => x !== key);
    } else if (new RegExp(`\\b(?:${POS})\\s+(?:an\\s+|mon\\s+|them\\s+)?(?:${words})\\b`).test(n)) {
      if (!next.preferProteins.includes(key)) next.preferProteins.push(key);
      next.excludeProteins = next.excludeProteins.filter((x) => x !== key);
    }
  }

  return next;
}

export function buildSmartPlan<T extends {
  id: number; slug: string; name: string; name_en: string; price: number; image_url: string;
  spicy_level: number; is_vegetarian: boolean; is_available: boolean; is_best_seller: boolean;
  is_recommended: boolean; popularity: number; protein: string; kind: string; allergens?: string;
  cost_price?: number | null;
}>(
  products: T[],
  opts: { people: number; budget: number; prefs: MiaPrefs; occasion?: string },
) {
  const pool = products.filter((p) => {
    if (!p.is_available || p.kind === "combo") return false;
    if (opts.prefs.noSpicy && p.spicy_level > 0) return false;
    if (opts.prefs.vegetarian && !p.is_vegetarian) return false;
    if (opts.prefs.excludeProteins.includes(p.protein)) return false;
    if (opts.prefs.excludeProteins.includes("seafood") && String(p.allergens || "").toLowerCase().includes("hải sản")) return false;
    if (opts.prefs.excludeIds.includes(p.id)) return false;
    return true;
  });

  const scoreItem = (p: T, profitFocus: boolean) => {
    let s = p.popularity + (p.is_best_seller ? 20 : 0) + (opts.prefs.preferProteins.includes(p.protein) ? 45 : 0);
    if (opts.prefs.mustInclude.includes(p.id)) s += 500;
    if (opts.occasion === "rainy" && p.kind === "hotpot") s += 35;
    if (opts.occasion === "drinks" && (p.kind === "meat" || p.kind === "seafood" || p.slug.includes("bia"))) s += 40;
    if (opts.occasion === "healthy" && (p.kind === "veg" || p.kind === "hotpot" || p.slug === "salad")) s += 35;
    if (profitFocus && p.cost_price != null && p.price > 0) {
      const margin = (p.price - p.cost_price) / p.price;
      s += Math.round(margin * 60);
    }
    return s;
  };

  const makeOption = (profitFocus: boolean, labelVi: string, labelEn: string) => {
    const byKind = (kinds: string[]) =>
      pool.filter((p) => kinds.includes(p.kind)).sort((a, b) => scoreItem(b, profitFocus) - scoreItem(a, profitFocus));

    const hots = opts.prefs.mode === "bbq" ? [] : byKind(["hotpot"]);
    const meats = opts.prefs.mode === "hotpot" ? [] : byKind(["meat", "seafood"]);
    const vegs = byKind(["veg"]);
    const sides = byKind(["side"]);
    const drinks = opts.occasion === "drinks"
      ? byKind(["drink"]).sort((a, b) => (b.slug.includes("bia") ? 1 : 0) - (a.slug.includes("bia") ? 1 : 0))
      : byKind(["drink"]).filter((d) => !d.slug.includes("bia"));
    const desserts = byKind(["dessert"]);

    const picked: { productId: number; name: string; name_en: string; price: number; image_url: string; quantity: number; reason: { vi: string; en: string }; isAiUpsell?: boolean }[] = [];
    let total = 0;

    const add = (p: T | undefined, qty: number, rVi: string, rEn: string, isAiUpsell = false) => {
      if (!p || total + p.price * qty > opts.budget) return false;
      const ex = picked.find((x) => x.productId === p.id);
      if (ex) ex.quantity += qty;
      else picked.push({ productId: p.id, name: p.name, name_en: p.name_en, price: p.price, image_url: p.image_url, quantity: qty, reason: { vi: rVi, en: rEn }, isAiUpsell });
      total += p.price * qty;
      return true;
    };

    // Must-include items first
    for (const id of opts.prefs.mustInclude) {
      const m = pool.find((x) => x.id === id);
      if (m) add(m, 1, "Món bạn đã yêu cầu", "Requested dish");
    }

    if (hots.length && !picked.some((x) => hots.some((h) => h.id === x.productId))) {
      add(hots[profitFocus && hots.length > 1 ? 1 : 0], 1, opts.occasion === "rainy" ? "Nồi lẩu nóng hổi ấm bụng" : "Nồi lẩu chia sẻ cả bàn", "Shared hotpot");
    }
    if (vegs.length) add(vegs[0], Math.max(1, Math.floor(opts.people / 3)), "Rau nấm cân bằng vị", "Greens & mushrooms");

    const meatTarget = opts.prefs.mode === "bbq" ? opts.people : Math.max(1, Math.ceil(opts.people * 0.75));
    for (let i = 0; i < meatTarget && meats.length > 0; i++) {
      const m = meats[(i + (profitFocus ? 1 : 0)) % meats.length];
      add(m, 1, m.kind === "seafood" ? "Hải sản nướng cân vị" : "Thịt nướng được yêu thích", "Popular grill choice");
    }

    // Smart High-Margin Upsells (Trà đào, Bắp phô mai, Kem dừa)
    const favDrink = drinks.find((d) => d.slug === "tra-dao") ?? drinks[0];
    if (favDrink) add(favDrink, Math.min(opts.people, 4), "Đồ uống giải ngấy (Gợi ý AI)", "Refreshing pairing (AI pick)", true);
    const favSide = sides.find((s) => s.slug === "bap-pho-mai") ?? sides[0];
    if (favSide) add(favSide, 1, "Món kèm ăn chung cực hợp (Gợi ý AI)", "Popular side pairing (AI pick)", true);
    if (opts.occasion === "date" && desserts.length) {
      add(desserts[0], 1, "Tráng miệng ngọt ngào cho cặp đôi", "Sweet finish for two", true);
    }

    return {
      label: { vi: labelVi, en: labelEn },
      budget: opts.budget,
      total,
      items: picked,
    };
  };

  const p1 = makeOption(false, "Cân bằng khẩu vị & Món bán chạy", "Balanced Popular Picks");
  const p2 = makeOption(true, "Gợi ý Đặc sản & Đồ uống kèm", "Chef's Specialty & Pairing");
  const plans = [p1];
  if (p2.items.length && JSON.stringify(p2.items.map((i) => i.productId)) !== JSON.stringify(p1.items.map((i) => i.productId))) {
    plans.push(p2);
  }
  return { selected: 0, plans };
}

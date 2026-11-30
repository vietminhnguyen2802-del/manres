import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, jsonError } from "@/lib/server/auth";
import { checkAiQuota, generateWithAi } from "@/lib/server/ai";

// Staff-only Operations Copilot & Weekly Menu Quiz.
// STRICT SECURITY: never exposes cost_price, profit, margin, or SaaS billing!
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const sops = await db.query<any>("SELECT id, category, title, content FROM sop_knowledge WHERE restaurant_id = $1 ORDER BY id ASC", [rid]);
  const promos = await db.query<any>(
    "SELECT name, code, discount_type, discount_value, min_order FROM promotions WHERE restaurant_id = $1 AND is_active = true AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE",
    [rid],
  );
  const products = await db.query<any>(
    "SELECT id, name, ingredients, allergens, spicy_level, is_available FROM products WHERE restaurant_id = $1 ORDER BY popularity DESC LIMIT 15",
    [rid],
  );

  // Auto-generate weekly menu & promo quiz for staff
  const quiz = [
    {
      id: "q1",
      question: `Khách dị ứng hải sản muốn ăn lẩu, món nào AN TOÀN để tư vấn?`,
      options: ["Lẩu hải sản", "Lẩu Tom Yum", "Lẩu bò / Lẩu nấm", "Tôm nướng"],
      correctIndex: 2,
      explain: "Lẩu bò và Lẩu nấm không chứa hải sản có vỏ.",
    },
    {
      id: "q2",
      question: promos[0] ? `Chương trình khuyến mãi tự động hiện tại ở quán là gì?` : `Quy tắc thay vỉ nướng chuẩn tại Lửa Hồng là bao lâu?`,
      options: promos[0]
        ? [promos[0].name, "Giảm 50% mọi hóa đơn", "Miễn phí toàn bộ bia", "Không có ưu đãi"]
        : ["Dưới 3 phút từ lúc nhận yêu cầu", "15 phút", "Khách tự thay", "Cuối bữa"],
      correctIndex: 0,
      explain: promos[0] ? `Đồng bộ online–offline: ${promos[0].name}.` : "Tốc độ phục vụ chiếm 35% sự hài lòng khách hàng.",
    },
    {
      id: "q3",
      question: "Khi khách phàn nàn món lên chậm (kịch bản CHARM), bước đầu tiên nhân viên cần làm là gì?",
      options: ["Tranh luận với khách", "Lắng nghe & xin lỗi trong 30 giây, kiểm tra bếp ngay", "Bỏ qua chờ bếp xong", "Yêu cầu khách trả tiền trước"],
      correctIndex: 1,
      explain: "SOP CHARM: Xin lỗi chân thành trong 30 giây và báo bếp ưu tiên ngay.",
    },
  ];

  return NextResponse.json({ sops, promos, products, quiz });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const { message } = await req.json().catch(() => ({}));
  const q = String(message || "").trim().slice(0, 500);
  if (!q) return jsonError("empty", 400);

  const sops = await db.query<any>("SELECT title, content FROM sop_knowledge WHERE restaurant_id = $1", [rid]);
  const promos = await db.query<any>("SELECT name, code, min_order FROM promotions WHERE restaurant_id = $1 AND is_active = true", [rid]);
  const prods = await db.query<any>("SELECT name, ingredients, allergens, is_available FROM products WHERE restaurant_id = $1", [rid]);

  const lower = q.toLowerCase();
  const matchedProd = prods.find((p) => lower.includes(p.name.toLowerCase()));
  let fallback = "";
  if (matchedProd) {
    fallback = `🍽️ **${matchedProd.name}** (${matchedProd.is_available ? "Đang còn món" : "Đang hết món"}):\n• Thành phần: ${matchedProd.ingredients}\n• Lưu ý dị ứng: ${matchedProd.allergens || "Không có chất gây dị ứng phổ biến"}.`;
  } else if (/khuyến mãi|promo|mã|giảm/.test(lower)) {
    fallback = `🎁 **Khuyến mãi đang chạy (đồng bộ Online–Offline):**\n${promos.map((p) => `• ${p.name}${p.code ? ` (Mã: ${p.code})` : ""} — Đơn từ ${Number(p.min_order).toLocaleString("vi-VN")}₫`).join("\n")}`;
  } else {
    fallback = `📘 **Trợ lý SOP Nhân viên:**\n${sops.map((s) => `• **${s.title}:** ${s.content}`).join("\n")}`;
  }

  const quota = await checkAiQuota(rid);
  if (!quota.allowed) {
    return NextResponse.json({ text: fallback, provider: "demo" });
  }

  const ai = await generateWithAi({
    systemPrompt: "Bạn là Trợ lý SOP & Đào tạo nhân viên nhà hàng. Chỉ trả lời về thành phần món, dị ứng, khuyến mãi và quy trình phục vụ. TUYỆT ĐỐI không nhắc giá vốn hay lợi nhuận.",
    userPrompt: `Nhân viên hỏi: "${q}". Thông tin chuẩn: ${fallback}`,
    fallbackText: fallback,
    restaurantId: rid,
    userId: user?.id ?? null,
    toolName: "staff_sop",
  });
  return NextResponse.json(ai);
}

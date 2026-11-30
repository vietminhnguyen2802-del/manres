import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getAuthUser, getTableSession, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const ts = getTableSession(req);
  const reviews = await db.query<any>(
    `SELECT id, customer_name, rating, comment, sentiment_category, sentiment_score, branch_name, created_at
     FROM customer_reviews WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 10`,
    [ts.rid],
  );
  return NextResponse.json({ reviews });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const b = await req.json().catch(() => ({}));
  const rating = Math.min(5, Math.max(1, Number(b.rating || 5)));
  const comment = String(b.comment || "").trim().slice(0, 500);
  if (!comment) return jsonError("validation_failed", 400);

  const lower = comment.toLowerCase();
  const cat = /chậm|lâu|đợi|phục vụ|nhân viên|thay vỉ/.test(lower)
    ? "service_speed"
    : /khói|bàn|ồn|lạnh|nóng|không gian|thái độ/.test(lower)
      ? "space_attitude"
      : "food_quality";
  const score = rating >= 4 ? "positive" : rating === 3 ? "neutral" : "negative";
  const aiReply =
    score === "positive"
      ? "Cảm ơn bạn đã yêu thích Lửa Hồng! Đừng quên tích đủ 5 dấu trải nghiệm để nhận ưu đãi lần tới nhé."
      : "Lửa Hồng chân thành xin lỗi về trải nghiệm chưa trọn vẹn, quản lý đã ghi nhận để khắc phục ngay!";

  const row = await db.one(
    `INSERT INTO customer_reviews(restaurant_id,customer_name,rating,comment,sentiment_category,sentiment_score,branch_name,ai_reply_suggestion)
     VALUES($1,$2,$3,$4,$5,$6,'CS1 Thủ Đức',$7) RETURNING *`,
    [ts.rid, b.customerName?.trim() || user?.name || "Khách tại bàn", rating, comment, cat, score, aiReply],
  );
  if (user?.id) {
    await db.query("UPDATE users SET loyalty_points = loyalty_points + 20 WHERE id = $1", [user.id]);
  }
  return NextResponse.json({ review: row }, { status: 201 });
}

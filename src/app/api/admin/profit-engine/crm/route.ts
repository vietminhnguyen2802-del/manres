import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { checkAiQuota, logAiUsage } from "@/lib/server/ai";

function draftReply(review: any): string {
  const name = review.customer_name || "Quý khách";
  const rating = Number(review.rating || 5);
  const cat = String(review.sentiment_category || "food_quality");
  if (rating >= 4) {
    return `Cảm ơn ${name} đã ghé Lửa Hồng và dành lời khen quý giá! Quán đã ghi nhận đánh giá của bạn và rất mong tiếp tục phục vụ bạn trong những bữa tiệc sắp tới.`;
  }
  if (cat === "service_speed") {
    return `Lửa Hồng thành thật xin lỗi ${name} vì trải nghiệm chờ món chưa tốt. Quản lý ca đã rà soát lại tốc độ ra món giờ cao điểm và xin gửi tặng voucher ưu đãi ở lần ghé tới để chuộc lỗi ạ!`;
  }
  if (cat === "space_attitude") {
    return `Cảm ơn góp ý thẳng thắn của ${name}. Quản lý chi nhánh ${review.branch_name || ""} đã kiểm tra lại không gian & nhắc nhở nhân sự ngay trong ngày để đảm bảo trải nghiệm thoải mái nhất cho bạn.`;
  }
  return `Thành thật xin lỗi ${name} vì chất lượng món chưa đạt kỳ vọng. Bếp trưởng đã kiểm tra lại định lượng và nguyên liệu ngay lập tức. Rất mong có cơ hội đón tiếp lại bạn!`;
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const [reviews, branches, regCustomers, guestOrders] = await Promise.all([
    db.query<any>(
      `SELECT * FROM customer_reviews WHERE restaurant_id = $1 ORDER BY resolved ASC, created_at DESC LIMIT 60`,
      [rid],
    ),
    db.query<any>(
      `SELECT branch_name, COUNT(*)::int AS count, ROUND(AVG(rating), 2) AS avg_rating,
              COUNT(*) FILTER (WHERE sentiment_score = 'negative')::int AS negatives,
              COUNT(*) FILTER (WHERE resolved = false)::int AS unresolved
       FROM customer_reviews WHERE restaurant_id = $1 GROUP BY branch_name ORDER BY avg_rating ASC`,
      [rid],
    ),
    db.query<any>(
      `SELECT u.id, u.name, u.email, COALESCE(u.phone, '') AS phone,
              u.loyalty_points, u.loyalty_stamps,
              COUNT(o.id)::int AS visits,
              COALESCE(SUM(o.total), 0)::bigint AS total_spent,
              MAX(o.created_at) AS last_visit
       FROM users u
       LEFT JOIN orders o ON o.customer_id = u.id AND o.restaurant_id = $1 AND o.status <> 'cancelled'
       WHERE u.role = 'customer' AND (u.restaurant_id = $1 OR u.restaurant_id IS NULL)
       GROUP BY u.id
       ORDER BY total_spent DESC, visits DESC`,
      [rid],
    ),
    db.query<any>(
      `SELECT COALESCE(NULLIF(TRIM(customer_name), ''), 'Khách bàn ' || COALESCE(t.table_number, 'lẻ')) AS guest_name,
              COALESCE(NULLIF(TRIM(customer_phone), ''), '') AS phone,
              COUNT(o.id)::int AS visits,
              COALESCE(SUM(o.total), 0)::bigint AS total_spent,
              MAX(o.created_at) AS last_visit
       FROM orders o
       LEFT JOIN tables t ON t.id = o.table_id
       WHERE o.restaurant_id = $1 AND o.customer_id IS NULL AND o.status <> 'cancelled'
         AND (o.customer_name IS NOT NULL OR o.customer_phone IS NOT NULL)
       GROUP BY 1, 2
       ORDER BY total_spent DESC LIMIT 20`,
      [rid],
    ),
  ]);

  // Build real Customer Directory
  const classifySegment = (visits: number, spent: number) => {
    if (spent >= 1_500_000 || visits >= 4) return "VIP";
    if (spent >= 600_000 || visits >= 2) return "Thân thiết";
    return "Khách mới";
  };

  const customers = [
    ...regCustomers.map((c) => {
      const visits = Number(c.visits || 0);
      const totalSpent = Number(c.total_spent || 0);
      return {
        id: `u-${c.id}`,
        name: c.name,
        contact: c.phone || c.email,
        type: "Thành viên",
        visits,
        totalSpent,
        avgBill: visits > 0 ? Math.round(totalSpent / visits) : 0,
        loyaltyPoints: Number(c.loyalty_points || 0),
        loyaltyStamps: Number(c.loyalty_stamps || 0),
        lastVisit: c.last_visit,
        segment: classifySegment(visits, totalSpent),
      };
    }),
    ...guestOrders.map((g, idx) => {
      const visits = Number(g.visits || 0);
      const totalSpent = Number(g.total_spent || 0);
      return {
        id: `g-${idx}`,
        name: g.guest_name,
        contact: g.phone || "Đặt tại bàn QR",
        type: "Khách vãng lai",
        visits,
        totalSpent,
        avgBill: visits > 0 ? Math.round(totalSpent / visits) : 0,
        loyaltyPoints: 0,
        loyaltyStamps: 0,
        lastVisit: g.last_visit,
        segment: classifySegment(visits, totalSpent),
      };
    }),
  ];

  const axisStats = ["food_quality", "service_speed", "space_attitude"].map((axis) => {
    const list = reviews.filter((r) => r.sentiment_category === axis);
    const pos = list.filter((r) => r.sentiment_score === "positive").length;
    const neg = list.filter((r) => r.sentiment_score === "negative").length;
    const avg = list.length ? Number((list.reduce((s, r) => s + Number(r.rating), 0) / list.length).toFixed(1)) : 5.0;
    return { axis, total: list.length, positive: pos, negative: neg, avgRating: avg };
  });

  const unresolvedNeg = reviews.filter((r) => r.sentiment_score === "negative" && !r.resolved).length;
  const avgRating = reviews.length
    ? Number((reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length).toFixed(2))
    : 5.0;
  const positivePct = reviews.length
    ? Math.round((reviews.filter((r) => r.sentiment_score === "positive").length / reviews.length) * 100)
    : 100;

  const consistencyAlert = branches.find((b) => Number(b.avg_rating) < 4.0 || Number(b.negatives) >= 1) ?? null;

  return NextResponse.json({
    reviews,
    customers,
    summary: {
      totalCustomers: customers.length,
      vipCount: customers.filter((c) => c.segment === "VIP").length,
      totalReviews: reviews.length,
      avgRating,
      positivePct,
      unresolvedCount: reviews.filter((r) => !r.resolved).length,
      unresolvedNeg,
    },
    axisStats,
    branches,
    consistencyAlert: consistencyAlert
      ? `Cần rà soát trải nghiệm tại ${consistencyAlert.branch_name} (${consistencyAlert.avg_rating}★ · ${consistencyAlert.negatives} phản hồi tiêu cực).`
      : null,
    zeroCostCampaigns: [
      {
        title: "Thẻ tích dấu 5 vị nước lẩu",
        detail: "Khách tích đủ 5 dấu tặng 1 Nồi Lẩu Kim Chi — tự động cộng dấu mỗi lần đặt hàng qua tài khoản.",
        costEst: "Chi phí vốn ~49.000₫ / 5 hóa đơn (~2.2% doanh thu)",
      },
      {
        title: "Google Maps Check-in 5★",
        detail: "Khách đánh giá kèm ảnh được tặng 1 ly Trà đào cam sả (vốn ~7.500₫), tăng tìm kiếm tự nhiên miễn phí.",
        costEst: "Chi phí vốn ~7.500₫ / đánh giá mới",
      },
    ],
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || "generate_reply");

  // 1. Save real owner reply and mark resolved
  if (action === "reply_review") {
    const id = Number(b.id);
    const reply = String(b.owner_reply || "").trim();
    if (!id || !reply) return jsonError("Vui lòng nhập nội dung phản hồi khách hàng.", 400);
    const updated = await db.one<any>(
      `UPDATE customer_reviews SET owner_reply = $1, resolved = true
       WHERE id = $2 AND restaurant_id = $3 RETURNING *`,
      [reply, id, rid],
    );
    if (!updated) return jsonError("not_found", 404);
    return NextResponse.json({ ok: true, review: updated, message: "Đã lưu phản hồi chính thức & đánh dấu đã xử lý." });
  }

  // 2. Toggle resolved status
  if (action === "toggle_resolved") {
    const id = Number(b.id);
    if (!id) return jsonError("Thiếu ID đánh giá.", 400);
    const updated = await db.one<any>(
      `UPDATE customer_reviews SET resolved = NOT resolved
       WHERE id = $1 AND restaurant_id = $2 RETURNING *`,
      [id, rid],
    );
    return NextResponse.json({ ok: true, review: updated });
  }

  // 3. AI Draft reply for a specific review (or batch)
  const quota = await checkAiQuota(rid, "crm_sentiment");
  if (!quota.allowed) return jsonError(quota.reason || "quota_exceeded", 403, { quota });

  if (b.id) {
    const rev = await db.one<any>("SELECT * FROM customer_reviews WHERE id = $1 AND restaurant_id = $2", [Number(b.id), rid]);
    if (!rev) return jsonError("not_found", 404);
    const suggestion = draftReply(rev);
    await db.query("UPDATE customer_reviews SET ai_reply_suggestion = $1 WHERE id = $2", [suggestion, rev.id]);
    await logAiUsage({ restaurantId: rid, userId: user!.id, toolName: "crm_sentiment", provider: "rule-engine", promptTokens: 90, completionTokens: 75 });
    return NextResponse.json({ ok: true, suggestion });
  }

  const pending = await db.query<any>("SELECT * FROM customer_reviews WHERE restaurant_id = $1 AND ai_reply_suggestion = ''", [rid]);
  for (const r of pending) {
    await db.query("UPDATE customer_reviews SET ai_reply_suggestion = $1 WHERE id = $2", [draftReply(r), r.id]);
  }
  await logAiUsage({ restaurantId: rid, userId: user!.id, toolName: "crm_sentiment", provider: "rule-engine", promptTokens: 160, completionTokens: 110 });
  return NextResponse.json({ ok: true, updated: pending.length, message: "Đã cập nhật đề xuất phản hồi AI cho toàn bộ đánh giá." });
}

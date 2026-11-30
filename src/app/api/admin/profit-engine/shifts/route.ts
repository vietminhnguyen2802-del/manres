import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { checkAiQuota, logAiUsage } from "@/lib/server/ai";

const VN_DAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function vnDayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${VN_DAYS[d.getDay()]} ${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`;
}

function positionToRoleSlot(pos: string): "kitchen" | "floor" | "cashier" {
  if (pos === "kitchen" || pos === "sous_chef") return "kitchen";
  if (pos === "cashier" || pos === "manager") return "cashier";
  return "floor";
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const [rawHeatmap, shifts, staff, rest] = await Promise.all([
    db.query<any>(
      `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS hour,
              COUNT(*)::int AS orders,
              COALESCE(SUM(total), 0)::bigint AS revenue
       FROM orders
       WHERE restaurant_id = $1 AND status <> 'cancelled'
         AND created_at >= now() - interval '30 days'
       GROUP BY 1 ORDER BY 1 ASC`,
      [rid],
    ),
    db.query<any>(
      `SELECT s.*, p.position AS staff_position, p.hourly_rate AS profile_hourly_rate, p.employment_type
       FROM staff_shifts s
       LEFT JOIN staff_profiles p ON p.id = s.staff_profile_id
       WHERE s.restaurant_id = $1 AND s.shift_date >= CURRENT_DATE - 3
       ORDER BY s.shift_date ASC, s.time_slot ASC, s.id ASC
       LIMIT 80`,
      [rid],
    ),
    db.query<any>(
      `SELECT id, full_name, position, employment_type, hourly_rate, monthly_base, status
       FROM staff_profiles
       WHERE restaurant_id = $1 AND status = 'active'
       ORDER BY id ASC`,
      [rid],
    ),
    db.one<any>("SELECT staff_monthly_budget FROM restaurants WHERE id = $1", [rid]),
  ]);

  // Fill complete business hours 10:00–22:00 so chart is scientific with zero gaps
  const heatMapByHour = new Map<number, { orders: number; revenue: number }>();
  for (const h of rawHeatmap) {
    heatMapByHour.set(Number(h.hour), { orders: Number(h.orders), revenue: Number(h.revenue) });
  }
  const heatmap = Array.from({ length: 13 }, (_, idx) => {
    const hour = 10 + idx;
    const hit = heatMapByHour.get(hour) ?? { orders: 0, revenue: 0 };
    return { hour, label: `${hour}h`, orders: hit.orders, revenue: hit.revenue };
  });

  const countIn = (startH: number, endH: number) =>
    heatmap.filter((h) => h.hour >= startH && h.hour < endH).reduce((s, h) => s + h.orders, 0);

  const lunchOrders = countIn(10, 14);
  const offPeakOrders = countIn(14, 17);
  const dinnerOrders = countIn(17, 23);
  const totalObs = Math.max(1, lunchOrders + offPeakOrders + dinnerOrders);

  const recommendations = [
    {
      slot: "10:00–14:00 (Ca Trưa)",
      hours: 4,
      sharePct: Math.round((lunchOrders / totalObs) * 100),
      traffic: lunchOrders >= offPeakOrders * 1.5 ? "Khá đông" : "Trung bình",
      ordersObserved: lunchOrders,
      recommendedKitchen: lunchOrders >= 20 ? 2 : 1,
      recommendedFloor: lunchOrders >= 20 ? 2 : 1,
      payrollNote: "Tập trung đẩy Combo Trưa nhanh; duy trì 1 bếp chính + 1-2 phục vụ.",
    },
    {
      slot: "14:00–17:00 (Thấp điểm)",
      hours: 3,
      sharePct: Math.round((offPeakOrders / totalObs) * 100),
      traffic: "Thấp điểm",
      ordersObserved: offPeakOrders,
      recommendedKitchen: 1,
      recommendedFloor: 1,
      payrollNote: "Chỉ bố trí 2 nhân sự trực sơ chế + tiếp khách lẻ (cắt ~30% giờ công nhàn rỗi) và chạy ưu đãi khung 14–17h.",
    },
    {
      slot: "17:00–22:00 (Cao điểm Tối)",
      hours: 5,
      sharePct: Math.round((dinnerOrders / totalObs) * 100),
      traffic: "Cao điểm",
      ordersObserved: dinnerOrders,
      recommendedKitchen: dinnerOrders >= 30 ? 3 : 2,
      recommendedFloor: dinnerOrders >= 30 ? 3 : 2,
      payrollNote: "Bố trí đủ line nướng + thu ngân + phục vụ để giữ thời gian ra món < 10 phút & thay vỉ < 2 phút.",
    },
  ];

  // Calculate scheduled labor cost in current window
  let totalScheduledHours = 0;
  let totalScheduledLaborCost = 0;
  const formattedShifts = shifts.map((s) => {
    const hrs = Number(s.hours || 4.5);
    const rate = Number(s.profile_hourly_rate || 34000);
    const shiftCost = s.status === "absent" ? 0 : Math.round(hrs * rate);
    if (s.status !== "absent") {
      totalScheduledHours += hrs;
      totalScheduledLaborCost += shiftCost;
    }
    const dateStr = String(s.shift_date).slice(0, 10);
    return {
      ...s,
      id: Number(s.id),
      shift_date: dateStr,
      day_label: vnDayLabel(dateStr),
      hours: hrs,
      hourly_rate: rate,
      shift_cost: shiftCost,
    };
  });

  const weeklyBudget = Math.round(Number(rest?.staff_monthly_budget || 38_000_000) / 4.33);

  return NextResponse.json({
    heatmap,
    shifts: formattedShifts,
    staff: staff.map((st) => ({
      ...st,
      id: Number(st.id),
      hourly_rate: Number(st.hourly_rate),
      monthly_base: Number(st.monthly_base),
    })),
    payrollWindow: {
      totalShifts: formattedShifts.length,
      totalHours: Number(totalScheduledHours.toFixed(1)),
      totalLaborCost: totalScheduledLaborCost,
      weeklyBudget,
    },
    recommendations,
    seasonalAlert: {
      active: [1, 2, 3, 8, 9, 10].includes(new Date().getMonth() + 1),
      message: "Ngành F&B thường biến động nhân sự mạnh vào Quý 1 (sau Tết) và Quý 3 (tháng 8–10). Nên duy trì sẵn 1–2 nhân sự part-time dự phòng ca tối.",
    },
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || "auto_schedule_week");

  // 1. Create a real shift for a chosen staff member
  if (action === "create_shift") {
    const profileId = b.staff_profile_id ? Number(b.staff_profile_id) : null;
    let staffName = String(b.staff_name || "").trim();
    let roleSlot: "kitchen" | "floor" | "cashier" =
      b.role_slot === "kitchen" || b.role_slot === "cashier" ? b.role_slot : "floor";

    if (profileId) {
      const prof = await db.one<any>(
        "SELECT id, full_name, position FROM staff_profiles WHERE id = $1 AND restaurant_id = $2",
        [profileId, rid],
      );
      if (prof) {
        staffName = prof.full_name;
        if (!b.role_slot) roleSlot = positionToRoleSlot(prof.position);
      }
    }
    if (!staffName) return jsonError("Vui lòng chọn nhân viên để xếp ca.", 400);

    const shiftDate = String(b.shift_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const timeSlot = String(b.time_slot || "17:00–22:00 (Cao điểm tối)").trim();
    const hours = Math.max(1, Math.min(12, Number(b.hours) || (timeSlot.includes("14:00") ? 3 : timeSlot.includes("10:00") ? 4 : 5)));
    const expectedOrders = Math.max(0, Math.round(Number(b.expected_orders) || (timeSlot.includes("17:00") ? 24 : timeSlot.includes("10:00") ? 12 : 4)));

    const row = await db.one<any>(
      `INSERT INTO staff_shifts(restaurant_id,staff_profile_id,staff_name,role_slot,shift_date,day_of_week,time_slot,hours,is_ai_recommended,expected_orders,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,false,$9,'scheduled') RETURNING *`,
      [rid, profileId, staffName, roleSlot, shiftDate, vnDayLabel(shiftDate), timeSlot, hours, expectedOrders],
    );
    return NextResponse.json({ ok: true, shift: row }, { status: 201 });
  }

  // 2. Update attendance / shift status
  if (action === "update_status") {
    const id = Number(b.id);
    const status = String(b.status || "");
    if (!id || !["scheduled", "confirmed", "completed", "absent"].includes(status)) {
      return jsonError("Trạng thái ca không hợp lệ.", 400);
    }
    const row = await db.one<any>(
      "UPDATE staff_shifts SET status = $1 WHERE id = $2 AND restaurant_id = $3 RETURNING *",
      [status, id, rid],
    );
    return NextResponse.json({ ok: true, shift: row });
  }

  // 3. Delete a shift
  if (action === "delete_shift") {
    const id = Number(b.id);
    if (!id) return jsonError("Thiếu ID ca làm.", 400);
    await db.query("DELETE FROM staff_shifts WHERE id = $1 AND restaurant_id = $2", [id, rid]);
    return NextResponse.json({ ok: true });
  }

  // 4. AI Auto-Schedule next 2 days using ACTUAL active staff from staff_profiles
  const quota = await checkAiQuota(rid, "shift_optimizer");
  if (!quota.allowed) return jsonError(quota.reason || "quota_exceeded", 403, { quota });

  const activeStaff = await db.query<any>(
    "SELECT * FROM staff_profiles WHERE restaurant_id = $1 AND status = 'active' ORDER BY id ASC",
    [rid],
  );
  if (activeStaff.length === 0) {
    return jsonError("Chưa có nhân viên đang làm việc trong danh sách Nhân sự để xếp ca.", 400);
  }

  const kitchens = activeStaff.filter((s) => s.position === "kitchen" || s.position === "sous_chef");
  const floors = activeStaff.filter((s) => s.position === "floor");
  const cashiers = activeStaff.filter((s) => s.position === "cashier" || s.position === "manager");

  let created = 0;
  for (let offset = 1; offset <= 2; offset++) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const dateStr = d.toISOString().slice(0, 10);
    const dayLabel = vnDayLabel(dateStr);

    const plan: { staff: any; role: "kitchen" | "floor" | "cashier"; slot: string; hrs: number; exp: number }[] = [];
    // Lunch 10:00-14:00: 1 kitchen + 1 floor
    if (kitchens[0]) plan.push({ staff: kitchens[0], role: "kitchen", slot: "10:00–14:00 (Ca Trưa)", hrs: 4, exp: 14 });
    if (floors[0]) plan.push({ staff: floors[0], role: "floor", slot: "10:00–14:00 (Ca Trưa)", hrs: 4, exp: 14 });
    // Off-peak 14:00-17:00: 1 lean floor/cashier
    const leanStaff = cashiers[0] ?? floors[0] ?? activeStaff[0];
    if (leanStaff) plan.push({ staff: leanStaff, role: positionToRoleSlot(leanStaff.position), slot: "14:00–17:00 (Thấp điểm)", hrs: 3, exp: 4 });
    // Dinner peak 17:00-22:00: up to 2 kitchen + 2 floor + 1 cashier
    for (const k of kitchens.slice(0, 2)) plan.push({ staff: k, role: "kitchen", slot: "17:00–22:00 (Cao điểm tối)", hrs: 5, exp: 28 });
    for (const f of floors.slice(0, 2)) plan.push({ staff: f, role: "floor", slot: "17:00–22:00 (Cao điểm tối)", hrs: 5, exp: 28 });
    if (cashiers[0]) plan.push({ staff: cashiers[0], role: "cashier", slot: "17:00–22:00 (Cao điểm tối)", hrs: 5, exp: 28 });

    for (const item of plan) {
      const exists = await db.one<any>(
        `SELECT id FROM staff_shifts
         WHERE restaurant_id = $1 AND shift_date = $2 AND time_slot = $3
           AND (staff_profile_id = $4 OR staff_name = $5) LIMIT 1`,
        [rid, dateStr, item.slot, item.staff.id, item.staff.full_name],
      );
      if (exists) continue;
      await db.query(
        `INSERT INTO staff_shifts(restaurant_id,staff_profile_id,staff_name,role_slot,shift_date,day_of_week,time_slot,hours,is_ai_recommended,expected_orders,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,true,$9,'scheduled')`,
        [rid, item.staff.id, item.staff.full_name, item.role, dateStr, dayLabel, item.slot, item.hrs, item.exp],
      );
      created++;
    }
  }

  await logAiUsage({ restaurantId: rid, userId: user!.id, toolName: "shift_optimizer", provider: "rule-engine", promptTokens: 120, completionTokens: 110 });
  return NextResponse.json({
    ok: true,
    created,
    message: created > 0 ? `AI đã phân bổ ${created} ca làm thực tế cho 2 ngày tới theo nhân sự hiện có.` : "Lịch ca 2 ngày tới đã được xếp đầy đủ cho nhân sự hiện tại.",
  });
}

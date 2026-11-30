import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

const VALID_POSITIONS = new Set(["kitchen", "sous_chef", "floor", "cashier", "manager"]);
const VALID_EMP_TYPES = new Set(["full_time", "part_time"]);
const VALID_STATUSES = new Set(["active", "on_leave", "inactive"]);

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const [rest, staff, recentShifts] = await Promise.all([
    db.one<any>("SELECT staff_monthly_budget FROM restaurants WHERE id = $1", [rid]),
    db.query<any>(
      `SELECT * FROM staff_profiles WHERE restaurant_id = $1
       ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'on_leave' THEN 1 ELSE 2 END, id ASC`,
      [rid],
    ),
    db.query<any>(
      `SELECT staff_profile_id, staff_name, status, COALESCE(hours, 4.5)::float AS hours
       FROM staff_shifts
       WHERE restaurant_id = $1 AND shift_date >= CURRENT_DATE - 30 AND status <> 'absent'`,
      [rid],
    ),
  ]);

  const hoursByProfile = new Map<number, { shifts: number; hours: number }>();
  for (const sh of recentShifts) {
    const pid = Number(sh.staff_profile_id || 0);
    if (pid > 0) {
      const cur = hoursByProfile.get(pid) ?? { shifts: 0, hours: 0 };
      cur.shifts += 1;
      cur.hours += Number(sh.hours || 4.5);
      hoursByProfile.set(pid, cur);
    }
  }

  let fixedMonthlyTotal = 0;
  let partTimeMonthlyEstimate = 0;
  let activeCount = 0;
  let fullTimeCount = 0;
  let partTimeCount = 0;
  let onLeaveCount = 0;

  const enriched = staff.map((s) => {
    const stat = hoursByProfile.get(Number(s.id)) ?? { shifts: 0, hours: 0 };
    const hourly = Number(s.hourly_rate || 0);
    const monthlyBase = Number(s.monthly_base || 0);
    const estMonthlyPay =
      s.status === "inactive"
        ? 0
        : s.employment_type === "full_time"
          ? monthlyBase > 0
            ? monthlyBase
            : Math.round(hourly * 208)
          : stat.hours > 0
            ? Math.round(stat.hours * hourly)
            : Math.round(hourly * 90); // ~20h/tuần nếu chưa xếp ca

    if (s.status === "active") {
      activeCount++;
      if (s.employment_type === "full_time") {
        fullTimeCount++;
        fixedMonthlyTotal += estMonthlyPay;
      } else {
        partTimeCount++;
        partTimeMonthlyEstimate += estMonthlyPay;
      }
    } else if (s.status === "on_leave") {
      onLeaveCount++;
    }

    return {
      ...s,
      id: Number(s.id),
      hourly_rate: hourly,
      monthly_base: monthlyBase,
      recent_shifts_30d: stat.shifts,
      recent_hours_30d: Number(stat.hours.toFixed(1)),
      estimated_monthly_pay: estMonthlyPay,
    };
  });

  const budgetMonthly = Number(rest?.staff_monthly_budget || 38_000_000);
  const estimatedTotalMonthly = fixedMonthlyTotal + partTimeMonthlyEstimate;
  const varianceFromBudget = budgetMonthly - estimatedTotalMonthly;

  return NextResponse.json({
    staff: enriched,
    payrollSummary: {
      budgetMonthly,
      fixedMonthlyTotal,
      partTimeMonthlyEstimate,
      estimatedTotalMonthly,
      varianceFromBudget,
      budgetUsagePct: budgetMonthly > 0 ? Number(((estimatedTotalMonthly / budgetMonthly) * 100).toFixed(1)) : 0,
      activeCount,
      fullTimeCount,
      partTimeCount,
      onLeaveCount,
      totalCount: enriched.length,
    },
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));

  const fullName = String(b.full_name || "").trim();
  if (!fullName) return jsonError("Vui lòng nhập họ tên nhân viên.", 400);

  const phone = String(b.phone || "").trim();
  const position = VALID_POSITIONS.has(String(b.position)) ? String(b.position) : "floor";
  const employmentType = VALID_EMP_TYPES.has(String(b.employment_type)) ? String(b.employment_type) : "full_time";
  const hourlyRate = Math.max(15000, Math.round(Number(b.hourly_rate) || 30000));
  const monthlyBase = employmentType === "full_time" ? Math.max(0, Math.round(Number(b.monthly_base) || hourlyRate * 208)) : 0;
  const hiredDate = String(b.hired_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const notes = String(b.notes || "").trim();

  const row = await db.one<any>(
    `INSERT INTO staff_profiles(restaurant_id,full_name,phone,position,employment_type,hourly_rate,monthly_base,status,hired_date,notes)
     VALUES($1,$2,$3,$4,$5,$6,$7,'active',$8,$9) RETURNING *`,
    [rid, fullName, phone, position, employmentType, hourlyRate, monthlyBase, hiredDate, notes],
  );
  return NextResponse.json({ ok: true, employee: row }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) return jsonError("Thiếu ID nhân viên.", 400);

  const cur = await db.one<any>("SELECT * FROM staff_profiles WHERE id = $1 AND restaurant_id = $2", [id, rid]);
  if (!cur) return jsonError("not_found", 404);

  const fullName = b.full_name !== undefined ? String(b.full_name).trim() || cur.full_name : cur.full_name;
  const phone = b.phone !== undefined ? String(b.phone).trim() : cur.phone;
  const position = VALID_POSITIONS.has(String(b.position)) ? String(b.position) : cur.position;
  const employmentType = VALID_EMP_TYPES.has(String(b.employment_type)) ? String(b.employment_type) : cur.employment_type;
  const hourlyRate = b.hourly_rate !== undefined ? Math.max(15000, Math.round(Number(b.hourly_rate) || cur.hourly_rate)) : Number(cur.hourly_rate);
  const monthlyBase =
    employmentType === "part_time"
      ? 0
      : b.monthly_base !== undefined
        ? Math.max(0, Math.round(Number(b.monthly_base) || 0))
        : Number(cur.monthly_base);
  const status = VALID_STATUSES.has(String(b.status)) ? String(b.status) : cur.status;
  const notes = b.notes !== undefined ? String(b.notes).trim() : cur.notes;

  const updated = await db.one<any>(
    `UPDATE staff_profiles
     SET full_name=$1, phone=$2, position=$3, employment_type=$4, hourly_rate=$5, monthly_base=$6, status=$7, notes=$8
     WHERE id=$9 AND restaurant_id=$10 RETURNING *`,
    [fullName, phone, position, employmentType, hourlyRate, monthlyBase, status, notes, id, rid],
  );
  return NextResponse.json({ ok: true, employee: updated });
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const id = Number(req.nextUrl.searchParams.get("id") || 0);
  if (!id) return jsonError("Thiếu ID nhân viên.", 400);
  await db.query("DELETE FROM staff_profiles WHERE id = $1 AND restaurant_id = $2", [id, rid]);
  return NextResponse.json({ ok: true });
}

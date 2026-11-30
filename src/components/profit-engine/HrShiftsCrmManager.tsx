"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users, CalendarClock, HeartHandshake, Plus, Pencil, Trash2, Sparkles, CheckCircle2,
  Clock, Phone, Star, MessageSquareReply, AlertTriangle, Search, X, Send, UserCheck, UserMinus,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import { fmt } from "@/lib/i18n";
import { Sheet } from "@/components/ui";
import { SlidingTabs } from "@/components/Motion";

const POSITIONS: Record<string, string> = {
  kitchen: "Bếp trưởng",
  sous_chef: "Phụ bếp",
  floor: "Phục vụ bàn",
  cashier: "Thu ngân / Lễ tân",
  manager: "Quản lý ca",
};

const ROLE_SLOTS: Record<string, string> = {
  kitchen: "Bếp",
  floor: "Phục vụ",
  cashier: "Thu ngân / QL",
};

const SHIFT_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  scheduled: { label: "Đã xếp", cls: "bg-white/10 text-neutral-200" },
  confirmed: { label: "Đã nhận ca", cls: "bg-sky-500/20 text-sky-200" },
  completed: { label: "Hoàn thành", cls: "bg-emerald-500/20 text-emerald-200" },
  absent: { label: "Vắng mặt", cls: "bg-red-500/20 text-red-200" },
};

const TIME_SLOTS = [
  { label: "10:00–14:00 (Ca Trưa)", hours: 4 },
  { label: "14:00–17:00 (Thấp điểm)", hours: 3 },
  { label: "17:00–22:00 (Cao điểm tối)", hours: 5 },
];

const AXIS_LABEL: Record<string, string> = {
  food_quality: "Chất lượng món ăn",
  service_speed: "Tốc độ phục vụ",
  space_attitude: "Không gian & Thái độ",
};

const EMPTY_EMP = {
  full_name: "",
  phone: "",
  position: "floor",
  employment_type: "full_time",
  hourly_rate: 32000,
  monthly_base: 7000000,
  status: "active",
  hired_date: new Date().toISOString().slice(0, 10),
  notes: "",
};

export function HrShiftsCrmManager() {
  const [subTab, setSubTab] = useState<"hr" | "shifts" | "crm">("hr");

  const [hr, setHr] = useState<any>(null);
  const [shiftsData, setShiftsData] = useState<any>(null);
  const [crm, setCrm] = useState<any>(null);
  const [notice, setNotice] = useState<{ text: string; tone?: "ok" | "err" } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // HR Form state
  const [empModal, setEmpModal] = useState<any>(null);
  const [empQuery, setEmpQuery] = useState("");
  const [empStatusFilter, setEmpStatusFilter] = useState<"all" | "active" | "on_leave" | "inactive">("all");

  // Shift Form state
  const [shiftForm, setShiftForm] = useState({
    staff_profile_id: "",
    shift_date: new Date().toISOString().slice(0, 10),
    time_slot: TIME_SLOTS[2].label,
    hours: 5,
    role_slot: "floor",
  });
  const [shiftDateFilter, setShiftDateFilter] = useState("");

  // CRM state
  const [custQuery, setCustQuery] = useState("");
  const [custSeg, setCustSeg] = useState<"all" | "VIP" | "Thân thiết" | "Khách mới">("all");
  const [revFilter, setRevFilter] = useState<"all" | "unresolved" | "food_quality" | "service_speed" | "space_attitude">("all");
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  const flash = (text: string, tone: "ok" | "err" = "ok") => {
    setNotice({ text, tone });
    setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  const loadAll = useCallback(async () => {
    const [rHr, rSh, rCrm] = await Promise.all([
      fetch("/api/admin/hr").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/profit-engine/shifts").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/admin/profit-engine/crm").then((r) => (r.ok ? r.json() : null)),
    ]);
    if (rHr) setHr(rHr);
    if (rSh) {
      setShiftsData(rSh);
      setShiftForm((prev) => {
        if (prev.staff_profile_id || !rSh.staff?.length) return prev;
        const first = rSh.staff[0];
        return {
          ...prev,
          staff_profile_id: String(first.id),
          role_slot: first.position === "kitchen" || first.position === "sous_chef" ? "kitchen" : first.position === "cashier" || first.position === "manager" ? "cashier" : "floor",
        };
      });
    }
    if (rCrm) setCrm(rCrm);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // --- HR Actions ---
  const saveEmployee = async () => {
    if (!empModal?.full_name?.trim()) return flash("Vui lòng nhập họ tên nhân viên.", "err");
    setBusy("save_emp");
    try {
      const isEdit = Boolean(empModal.id);
      const r = await fetch("/api/admin/hr", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...empModal,
          hourly_rate: Number(empModal.hourly_rate),
          monthly_base: empModal.employment_type === "full_time" ? Number(empModal.monthly_base) : 0,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return flash(j.error || "Không thể lưu hồ sơ nhân sự.", "err");
      setEmpModal(null);
      flash(isEdit ? `Đã cập nhật hồ sơ ${empModal.full_name}.` : `Đã thêm nhân sự ${empModal.full_name}.`);
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const quickToggleStatus = async (emp: any) => {
    const nextStatus = emp.status === "active" ? "on_leave" : "active";
    setBusy(`st-${emp.id}`);
    try {
      const r = await fetch("/api/admin/hr", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: emp.id, status: nextStatus }),
      });
      if (r.ok) {
        flash(`${emp.full_name}: đã chuyển sang ${nextStatus === "active" ? "Đang làm việc" : "Tạm nghỉ"}.`);
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const deleteEmployee = async (emp: any) => {
    if (!confirm(`Xóa hồ sơ nhân sự "${emp.full_name}"?`)) return;
    setBusy(`del-${emp.id}`);
    try {
      const r = await fetch(`/api/admin/hr?id=${emp.id}`, { method: "DELETE" });
      if (r.ok) {
        flash(`Đã xóa hồ sơ ${emp.full_name}.`);
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  // --- Shift Actions ---
  const createShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftForm.staff_profile_id) return flash("Vui lòng chọn nhân viên.", "err");
    setBusy("create_shift");
    try {
      const r = await fetch("/api/admin/profit-engine/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_shift",
          staff_profile_id: Number(shiftForm.staff_profile_id),
          shift_date: shiftForm.shift_date,
          time_slot: shiftForm.time_slot,
          hours: Number(shiftForm.hours),
          role_slot: shiftForm.role_slot,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return flash(j.error || "Không thể tạo ca làm.", "err");
      flash("Đã thêm ca làm mới vào lịch vận hành.");
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const updateShiftStatus = async (id: number, status: string) => {
    setBusy(`sh-${id}`);
    try {
      await fetch("/api/admin/profit-engine/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", id, status }),
      });
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const deleteShift = async (id: number) => {
    setBusy(`shdel-${id}`);
    try {
      await fetch("/api/admin/profit-engine/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_shift", id }),
      });
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const runAutoSchedule = async () => {
    setBusy("auto_sched");
    try {
      const r = await fetch("/api/admin/profit-engine/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "auto_schedule_week" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return flash(j.error || "Không thể xếp ca tự động.", "err");
      flash(j.message || "Đã xếp ca tự động.");
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  // --- CRM Actions ---
  const saveReply = async (rev: any) => {
    const text = (replyDrafts[rev.id] ?? rev.owner_reply ?? rev.ai_reply_suggestion ?? "").trim();
    if (!text) return flash("Vui lòng nhập nội dung phản hồi.", "err");
    setBusy(`rep-${rev.id}`);
    try {
      const r = await fetch("/api/admin/profit-engine/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reply_review", id: rev.id, owner_reply: text }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return flash(j.error || "Không thể lưu phản hồi.", "err");
      flash(`Đã lưu phản hồi cho khách hàng ${rev.customer_name} & đánh dấu đã xử lý.`);
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const toggleResolved = async (id: number) => {
    setBusy(`res-${id}`);
    try {
      await fetch("/api/admin/profit-engine/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_resolved", id }),
      });
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const draftWithAi = async (rev: any) => {
    setBusy(`ai-${rev.id}`);
    try {
      const r = await fetch("/api/admin/profit-engine/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_reply", id: rev.id }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.suggestion) {
        setReplyDrafts((prev) => ({ ...prev, [rev.id]: j.suggestion }));
      }
    } finally {
      setBusy(null);
    }
  };

  // Filtered lists
  const filteredStaff = useMemo(() => {
    const list: any[] = hr?.staff ?? [];
    return list.filter((s) => {
      if (empStatusFilter !== "all" && s.status !== empStatusFilter) return false;
      if (empQuery.trim()) {
        const q = empQuery.toLowerCase();
        return `${s.full_name} ${s.phone} ${POSITIONS[s.position] || ""}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [hr, empQuery, empStatusFilter]);

  const filteredShifts = useMemo(() => {
    const list: any[] = shiftsData?.shifts ?? [];
    if (!shiftDateFilter) return list;
    return list.filter((s) => s.shift_date === shiftDateFilter);
  }, [shiftsData, shiftDateFilter]);

  const filteredCustomers = useMemo(() => {
    const list: any[] = crm?.customers ?? [];
    return list.filter((c) => {
      if (custSeg !== "all" && c.segment !== custSeg) return false;
      if (custQuery.trim()) {
        const q = custQuery.toLowerCase();
        return `${c.name} ${c.contact}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [crm, custQuery, custSeg]);

  const filteredReviews = useMemo(() => {
    const list: any[] = crm?.reviews ?? [];
    return list.filter((r) => {
      if (revFilter === "unresolved") return !r.resolved;
      if (revFilter !== "all") return r.sentiment_category === revFilter;
      return true;
    });
  }, [crm, revFilter]);

  if (!hr || !shiftsData || !crm) {
    return <div className="skeleton h-96 rounded-3xl" />;
  }

  const ps = hr.payrollSummary;

  return (
    <div className="space-y-5" data-testid="ops-panel">
      {/* Top Subtab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SlidingTabs
          value={subTab}
          onChange={setSubTab}
          ariaLabel="Chức năng Nhân sự, Xếp ca và CRM"
          items={[
            { key: "hr", label: "1. Quản lý Nhân sự & Quỹ lương", icon: Users, testId: "ops-subtab-hr" },
            { key: "shifts", label: "2. Lịch Xếp Ca & Giờ Cao Điểm", icon: CalendarClock, testId: "ops-subtab-shifts" },
            { key: "crm", label: "3. CRM Khách hàng & Đánh giá", icon: HeartHandshake, testId: "ops-subtab-crm" },
          ]}
        />
        {notice && (
          <div className={`animate-panel-in rounded-xl border px-3.5 py-2 text-xs font-medium ${notice.tone === "err" ? "border-red-500/40 bg-red-500/10 text-red-200" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"}`}>
            {notice.text}
          </div>
        )}
      </div>

      {/* ===================== SUBTAB 1: HR & PAYROLL ===================== */}
      <div hidden={subTab !== "hr"} className="animate-panel-in space-y-5">
          {/* Payroll & Headcount Summary */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-4">
              <div className="text-xs text-muted">Nhân sự đang làm việc</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-white">{ps.activeCount} <span className="text-sm font-normal text-muted">/ {ps.totalCount} hồ sơ</span></div>
              <div className="mt-1 text-xs text-muted">{ps.fullTimeCount} toàn thời gian · {ps.partTimeCount} part-time · {ps.onLeaveCount} tạm nghỉ</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-muted">Dự chi lương tháng hiện tại</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-white">{fmt(ps.estimatedTotalMonthly)}</div>
              <div className="mt-1 text-xs text-muted">Lương cứng {fmt(ps.fixedMonthlyTotal)} + Part-time {fmt(ps.partTimeMonthlyEstimate)}</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-muted">Ngân sách nhân sự (từ Profit Engine)</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-sky-300">{fmt(ps.budgetMonthly)}</div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all ${ps.budgetUsagePct > 100 ? "bg-red-400" : ps.budgetUsagePct > 85 ? "bg-amber-400" : "bg-emerald-400"}`}
                  style={{ width: `${Math.min(100, ps.budgetUsagePct)}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-muted">Đã dùng {ps.budgetUsagePct}% định mức tháng</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-muted">Chênh lệch quỹ lương</div>
              <div className={`mt-1 text-2xl font-bold tabular-nums ${ps.varianceFromBudget >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                {ps.varianceFromBudget >= 0 ? `+${fmt(ps.varianceFromBudget)}` : fmt(ps.varianceFromBudget)}
              </div>
              <div className="mt-1 text-xs text-muted">
                {ps.varianceFromBudget >= 0 ? "Nằm trong ngân sách P&L an toàn" : "Đang vượt ngân sách — cần tối ưu ca part-time"}
              </div>
            </div>
          </div>

          {/* Filter & Add Staff Toolbar */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Hồ sơ Nhân sự & Bảng lương định mức</h2>
                <p className="text-xs text-muted">Quản lý trực tiếp nhân viên Bếp, Phục vụ, Thu ngân và đồng bộ thẳng sang lịch xếp ca.</p>
              </div>
              <button
                type="button"
                data-testid="add-employee-btn"
                onClick={() => setEmpModal({ ...EMPTY_EMP })}
                className="btn-primary btn-sm"
              >
                <Plus size={15} /> Thêm nhân sự mới
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  className="input pl-9 text-sm"
                  placeholder="Tìm theo họ tên, số điện thoại, vị trí..."
                  value={empQuery}
                  onChange={(e) => setEmpQuery(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {([
                  ["all", "Tất cả"],
                  ["active", "Đang làm"],
                  ["on_leave", "Tạm nghỉ"],
                  ["inactive", "Đã nghỉ"],
                ] as const).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEmpStatusFilter(k)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      empStatusFilter === k ? "bg-white text-neutral-900" : "bg-white/[.05] text-neutral-300 hover:bg-white/10"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-sm">
                <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="py-2.5 pr-3">Nhân viên</th>
                    <th className="px-2">Vị trí</th>
                    <th className="px-2">Hình thức</th>
                    <th className="px-2 text-right">Đơn giá / Lương cứng</th>
                    <th className="px-2 text-right">Công 30 ngày</th>
                    <th className="px-2 text-right">Dự chi tháng</th>
                    <th className="px-2 text-center">Trạng thái</th>
                    <th className="pl-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredStaff.map((s) => (
                    <tr key={s.id} className="hover:bg-white/[.02]">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-white">{s.full_name}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                          {s.phone && <span className="inline-flex items-center gap-1"><Phone size={11} />{s.phone}</span>}
                          <span>· Vào {String(s.hired_date).slice(0, 10)}</span>
                        </div>
                        {s.notes && <div className="mt-0.5 line-clamp-1 text-[11px] text-neutral-400">{s.notes}</div>}
                      </td>
                      <td className="px-2">
                        <span className="chip whitespace-nowrap bg-white/[.07] text-neutral-200">{POSITIONS[s.position] ?? s.position}</span>
                      </td>
                      <td className="px-2 whitespace-nowrap text-xs text-neutral-300">
                        {s.employment_type === "full_time" ? "Toàn thời gian" : "Bán thời gian"}
                      </td>
                      <td className="px-2 text-right tabular-nums whitespace-nowrap">
                        <div className="font-medium text-neutral-100">{fmt(s.hourly_rate)}/h</div>
                        {s.employment_type === "full_time" && <div className="text-[11px] text-muted">Cứng: {fmt(s.monthly_base)}</div>}
                      </td>
                      <td className="px-2 text-right tabular-nums whitespace-nowrap text-xs text-neutral-300">
                        <div>{s.recent_shifts_30d} ca</div>
                        <div className="text-muted">{s.recent_hours_30d} giờ</div>
                      </td>
                      <td className="px-2 text-right font-semibold tabular-nums whitespace-nowrap text-amber-200">
                        {fmt(s.estimated_monthly_pay)}
                      </td>
                      <td className="px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy === `st-${s.id}`}
                          onClick={() => quickToggleStatus(s)}
                          title="Nhấn để chuyển nhanh Đang làm / Tạm nghỉ"
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                            s.status === "active"
                              ? "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                              : s.status === "on_leave"
                                ? "bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                                : "bg-white/10 text-neutral-400"
                          }`}
                        >
                          {s.status === "active" ? <><UserCheck size={12} /> Đang làm</> : s.status === "on_leave" ? <><UserMinus size={12} /> Tạm nghỉ</> : "Đã nghỉ"}
                        </button>
                      </td>
                      <td className="pl-2 text-right">
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => setEmpModal({ ...s })} className="icon-btn !h-8 !w-8" title="Chỉnh sửa"><Pencil size={14} /></button>
                          <button type="button" disabled={busy === `del-${s.id}`} onClick={() => deleteEmployee(s)} className="icon-btn !h-8 !w-8 text-red-300" title="Xóa"><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredStaff.length === 0 && (
                    <tr><td colSpan={8} className="py-8 text-center text-muted">Không có nhân sự phù hợp bộ lọc.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      {/* ===================== SUBTAB 2: SHIFT SCHEDULER ===================== */}
      <div hidden={subTab !== "shifts"} className="animate-panel-in space-y-5">
          {/* Heatmap & Window Recommendations */}
          <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Mật độ đơn hàng theo khung giờ (30 ngày)</h2>
                  <p className="text-xs text-muted">Cơ sở thực tế để cắt giờ công nhàn rỗi khung 14–17h và dồn người cho cao điểm tối.</p>
                </div>
                <span className="chip shrink-0 whitespace-nowrap bg-white/[.06] text-xs text-neutral-300">10:00 – 22:00</span>
              </div>
              <div className="h-56">
                {subTab === "shifts" && (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={shiftsData.heatmap}>
                      <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                      <XAxis dataKey="label" stroke="#888" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#888" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                      <Tooltip
                        contentStyle={{ background: "#1b1b1b", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, fontSize: 12 }}
                        formatter={(val: any, name: any) => [name === "orders" ? `${val} đơn` : fmt(Number(val)), name === "orders" ? "Số đơn" : "Doanh thu"]}
                      />
                      <Bar dataKey="orders" radius={[6, 6, 0, 0]} barSize={20} isAnimationActive={false}>
                        {shiftsData.heatmap.map((entry: any) => (
                          <Cell
                            key={entry.hour}
                            fill={entry.hour >= 17 && entry.hour <= 21 ? "#E85D26" : entry.hour >= 14 && entry.hour < 17 ? "#525252" : "#F5A623"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="card p-5 space-y-3">
              <h2 className="text-base font-bold">Định mức nhân sự khuyến nghị theo ca</h2>
              <div className="space-y-2.5">
                {shiftsData.recommendations.map((rec: any) => (
                  <div key={rec.slot} className="rounded-2xl border border-line bg-black/25 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{rec.slot}</span>
                      <span className="text-xs font-semibold text-amber-300">{rec.ordersObserved} đơn ({rec.sharePct}%)</span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-neutral-300">
                      <span>Bếp: <b>{rec.recommendedKitchen} người</b></span>
                      <span>·</span>
                      <span>Phục vụ: <b>{rec.recommendedFloor} người</b></span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{rec.payrollNote}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Add Shift + AI Auto-Schedule */}
          <form onSubmit={createShift} className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Phân công ca làm thực tế</h2>
                <p className="text-xs text-muted">
                  Lịch hiện tại: <b>{shiftsData.payrollWindow.totalShifts} ca</b> · <b>{shiftsData.payrollWindow.totalHours} giờ công</b> · Dự chi <b className="text-amber-300">{fmt(shiftsData.payrollWindow.totalLaborCost)}</b> (Định mức tuần: {fmt(shiftsData.payrollWindow.weeklyBudget)})
                </p>
              </div>
              <button
                type="button"
                data-testid="auto-schedule-btn"
                disabled={busy === "auto_sched"}
                onClick={runAutoSchedule}
                className="btn-ghost btn-sm border-primary/40 text-orange-200 hover:bg-primary/15"
              >
                <Sparkles size={14} /> {busy === "auto_sched" ? "Đang phân bổ..." : "AI Xếp Ca Tự Động (2 ngày tới)"}
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-xs text-muted">
                Nhân sự thực tế
                <select
                  className="input mt-1 text-sm"
                  value={shiftForm.staff_profile_id}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const st = shiftsData.staff.find((x: any) => String(x.id) === pid);
                    setShiftForm((p) => ({
                      ...p,
                      staff_profile_id: pid,
                      role_slot: st ? (st.position === "kitchen" || st.position === "sous_chef" ? "kitchen" : st.position === "cashier" || st.position === "manager" ? "cashier" : "floor") : p.role_slot,
                    }));
                  }}
                >
                  {shiftsData.staff.map((st: any) => (
                    <option key={st.id} value={st.id}>{st.full_name} ({POSITIONS[st.position] ?? st.position})</option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-muted">
                Ngày làm việc
                <input
                  type="date"
                  className="input mt-1 text-sm"
                  value={shiftForm.shift_date}
                  onChange={(e) => setShiftForm((p) => ({ ...p, shift_date: e.target.value }))}
                />
              </label>

              <label className="text-xs text-muted">
                Khung ca
                <select
                  className="input mt-1 text-sm"
                  value={shiftForm.time_slot}
                  onChange={(e) => {
                    const slot = TIME_SLOTS.find((x) => x.label === e.target.value);
                    setShiftForm((p) => ({ ...p, time_slot: e.target.value, hours: slot?.hours ?? p.hours }));
                  }}
                >
                  {TIME_SLOTS.map((s) => (
                    <option key={s.label} value={s.label}>{s.label}</option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-muted">
                Vị trí ca & Số giờ
                <div className="mt-1 grid grid-cols-[1fr_72px] gap-1.5">
                  <select className="input text-sm" value={shiftForm.role_slot} onChange={(e) => setShiftForm((p) => ({ ...p, role_slot: e.target.value }))}>
                    <option value="kitchen">Bếp</option>
                    <option value="floor">Phục vụ</option>
                    <option value="cashier">Thu ngân</option>
                  </select>
                  <input type="number" min={1} max={12} step={0.5} className="input text-sm text-center" value={shiftForm.hours} onChange={(e) => setShiftForm((p) => ({ ...p, hours: Number(e.target.value) }))} />
                </div>
              </label>

              <div className="flex items-end">
                <button type="submit" disabled={busy === "create_shift"} className="btn-primary w-full justify-center">
                  <Plus size={15} /> Xếp ca ngay
                </button>
              </div>
            </div>
          </form>

          {/* Shifts Schedule Table */}
          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Danh sách ca làm & Chấm công</h3>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  className="input !w-44 text-xs"
                  value={shiftDateFilter}
                  onChange={(e) => setShiftDateFilter(e.target.value)}
                />
                {shiftDateFilter && (
                  <button type="button" onClick={() => setShiftDateFilter("")} className="btn-ghost btn-sm text-xs">Hiện tất cả</button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-sm">
                <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="py-2 pr-3">Ngày</th>
                    <th className="px-2">Khung giờ</th>
                    <th className="px-2">Nhân sự</th>
                    <th className="px-2">Bộ phận</th>
                    <th className="px-2 text-right">Giờ / Chi phí ca</th>
                    <th className="px-2 text-center">Chấm công</th>
                    <th className="pl-2 text-right">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredShifts.map((sh: any) => {
                    const stMeta = SHIFT_STATUS_LABEL[sh.status] ?? SHIFT_STATUS_LABEL.scheduled;
                    return (
                      <tr key={sh.id} className="hover:bg-white/[.02]">
                        <td className="py-2.5 pr-3 whitespace-nowrap text-xs font-semibold text-neutral-200">
                          {sh.day_label}
                        </td>
                        <td className="px-2 text-xs text-neutral-300">
                          <span className="inline-flex items-center gap-1"><Clock size={12} className="text-muted" />{sh.time_slot}</span>
                        </td>
                        <td className="px-2 font-medium text-white">
                          {sh.staff_name}
                          {sh.is_ai_recommended && <span className="ml-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-orange-300">AI</span>}
                        </td>
                        <td className="px-2 text-xs text-muted">{ROLE_SLOTS[sh.role_slot] ?? sh.role_slot}</td>
                        <td className="px-2 text-right tabular-nums text-xs">
                          <div className="font-medium text-neutral-100">{sh.hours}h · {fmt(sh.shift_cost)}</div>
                        </td>
                        <td className="px-2 text-center">
                          <select
                            aria-label="Trạng thái chấm công"
                            disabled={busy === `sh-${sh.id}`}
                            value={sh.status}
                            onChange={(e) => updateShiftStatus(sh.id, e.target.value)}
                            className={`rounded-full border border-white/10 px-2.5 py-1 text-xs font-semibold outline-none ${stMeta.cls}`}
                          >
                            <option value="scheduled" className="bg-neutral-900 text-white">Đã xếp</option>
                            <option value="confirmed" className="bg-neutral-900 text-white">Đã nhận ca</option>
                            <option value="completed" className="bg-neutral-900 text-white">Hoàn thành</option>
                            <option value="absent" className="bg-neutral-900 text-white">Vắng mặt</option>
                          </select>
                        </td>
                        <td className="pl-2 text-right">
                          <button type="button" disabled={busy === `shdel-${sh.id}`} onClick={() => deleteShift(sh.id)} className="icon-btn !h-8 !w-8 text-red-300" title="Xóa ca">
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredShifts.length === 0 && (
                    <tr><td colSpan={7} className="py-8 text-center text-muted">Chưa có ca làm trong ngày đã chọn.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      {/* ===================== SUBTAB 3: CRM & REVIEWS ===================== */}
      <div hidden={subTab !== "crm"} className="animate-panel-in space-y-5">
          {/* CRM KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-4">
              <div className="text-xs text-muted">Khách hàng lưu hồ sơ</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-white">{crm.summary.totalCustomers}</div>
              <div className="mt-1 text-xs text-amber-300">{crm.summary.vipCount} khách hạng VIP</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-muted">Điểm hài lòng trung bình</div>
              <div className="mt-1 flex items-baseline gap-1.5 text-2xl font-bold tabular-nums text-white">
                {crm.summary.avgRating} <Star size={18} className="fill-amber-400 text-amber-400" />
              </div>
              <div className="mt-1 text-xs text-emerald-300">{crm.summary.positivePct}% đánh giá tích cực</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-muted">Đánh giá chờ phản hồi</div>
              <div className={`mt-1 text-2xl font-bold tabular-nums ${crm.summary.unresolvedNeg > 0 ? "text-red-300" : "text-white"}`}>
                {crm.summary.unresolvedCount}
              </div>
              <div className="mt-1 text-xs text-muted">{crm.summary.unresolvedNeg} góp ý tiêu cực cần ưu tiên</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-muted">Chỉ số 3 trục dịch vụ</div>
              <div className="mt-1.5 space-y-1 text-xs">
                {crm.axisStats.map((ax: any) => (
                  <div key={ax.axis} className="flex justify-between">
                    <span className="text-muted">{AXIS_LABEL[ax.axis] ?? ax.axis}</span>
                    <b className={ax.avgRating < 4 ? "text-amber-300" : "text-emerald-300"}>{ax.avgRating}★ ({ax.total})</b>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {crm.consistencyAlert && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300" />
              <span>{crm.consistencyAlert}</span>
            </div>
          )}

          {/* Customer Directory */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Danh bạ Khách hàng & Hạng thành viên</h2>
                <p className="text-xs text-muted">Tổng hợp tự động từ lịch sử đơn hàng & tài khoản tích điểm của quán.</p>
              </div>
              <div className="flex flex-wrap gap-1">
                {(["all", "VIP", "Thân thiết", "Khách mới"] as const).map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setCustSeg(seg)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${custSeg === seg ? "bg-white text-neutral-900" : "bg-white/[.05] text-neutral-300 hover:bg-white/10"}`}
                  >
                    {seg === "all" ? "Tất cả" : seg}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input pl-9 text-sm" placeholder="Tìm khách hàng theo tên, SĐT, email..." value={custQuery} onChange={(e) => setCustQuery(e.target.value)} />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="py-2 pr-3">Khách hàng</th>
                    <th className="px-2">Phân hạng</th>
                    <th className="px-2 text-right">Số lần ghé</th>
                    <th className="px-2 text-right">Tổng chi tiêu</th>
                    <th className="px-2 text-right">Hóa đơn TB</th>
                    <th className="pl-2 text-right">Tích lũy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredCustomers.map((c: any) => (
                    <tr key={c.id} className="hover:bg-white/[.02]">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-xs text-muted">{c.contact} · {c.type}</div>
                      </td>
                      <td className="px-2">
                        <span className={`chip ${c.segment === "VIP" ? "bg-amber-500/20 text-amber-200" : c.segment === "Thân thiết" ? "bg-sky-500/20 text-sky-200" : "bg-white/10 text-neutral-300"}`}>
                          {c.segment}
                        </span>
                      </td>
                      <td className="px-2 text-right tabular-nums">{c.visits} lượt</td>
                      <td className="px-2 text-right font-semibold tabular-nums text-emerald-300">{fmt(c.totalSpent)}</td>
                      <td className="px-2 text-right tabular-nums text-neutral-300">{fmt(c.avgBill)}</td>
                      <td className="pl-2 text-right text-xs text-muted tabular-nums">
                        {c.loyaltyStamps}/5 dấu · {c.loyaltyPoints} điểm
                      </td>
                    </tr>
                  ))}
                  {filteredCustomers.length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-muted">Chưa có khách hàng khớp bộ lọc.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Review Reply Center */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Hộp thư Đánh giá & Phản hồi khách hàng</h2>
                <p className="text-xs text-muted">Trả lời trực tiếp và đánh dấu trạng thái xử lý cho từng phản hồi thực tế.</p>
              </div>
              <div className="flex flex-wrap gap-1">
                {([
                  ["all", "Tất cả"],
                  ["unresolved", "Chờ xử lý"],
                  ["food_quality", "Món ăn"],
                  ["service_speed", "Tốc độ"],
                  ["space_attitude", "Không gian"],
                ] as const).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setRevFilter(k)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${revFilter === k ? "bg-white text-neutral-900" : "bg-white/[.05] text-neutral-300 hover:bg-white/10"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {filteredReviews.map((rev: any) => {
                const draftVal = replyDrafts[rev.id] ?? rev.owner_reply ?? "";
                return (
                  <div key={rev.id} className={`rounded-2xl border p-4 space-y-3 ${rev.resolved ? "border-line bg-black/20" : rev.sentiment_score === "negative" ? "border-red-500/35 bg-red-500/[.05]" : "border-white/15 bg-black/30"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-sm text-white">{rev.customer_name}</b>
                        <span className="text-xs text-amber-300">{"★".repeat(rev.rating)}{"☆".repeat(5 - rev.rating)}</span>
                        <span className="chip bg-white/[.07] text-[11px] text-neutral-300">{AXIS_LABEL[rev.sentiment_category] ?? rev.sentiment_category}</span>
                        <span className="text-[11px] text-muted">{rev.branch_name}</span>
                      </div>
                      <button
                        type="button"
                        disabled={busy === `res-${rev.id}`}
                        onClick={() => toggleResolved(rev.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          rev.resolved ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        <CheckCircle2 size={12} /> {rev.resolved ? "Đã xử lý" : "Chờ xử lý"}
                      </button>
                    </div>

                    <p className="text-sm leading-relaxed text-neutral-200">&ldquo;{rev.comment}&rdquo;</p>

                    {rev.owner_reply && (
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
                        <b className="text-emerald-300">Phản hồi chính thức đã lưu:</b> {rev.owner_reply}
                      </div>
                    )}

                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={2}
                        className="input text-xs"
                        placeholder="Nhập lời phản hồi gửi khách hàng..."
                        value={draftVal}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          {rev.ai_reply_suggestion && (
                            <button
                              type="button"
                              onClick={() => setReplyDrafts((prev) => ({ ...prev, [rev.id]: rev.ai_reply_suggestion }))}
                              className="btn-ghost btn-sm text-xs"
                            >
                              <MessageSquareReply size={13} /> Điền mẫu gợi ý
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy === `ai-${rev.id}`}
                            onClick={() => draftWithAi(rev)}
                            className="btn-ghost btn-sm text-xs text-orange-200"
                          >
                            <Sparkles size={13} /> {busy === `ai-${rev.id}` ? "Đang soạn..." : "AI Soạn phản hồi mới"}
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={busy === `rep-${rev.id}`}
                          onClick={() => saveReply(rev)}
                          className="btn-primary btn-sm text-xs"
                        >
                          <Send size={13} /> Lưu phản hồi & Đóng ticket
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Zero-Cost Loyalty Campaigns */}
          <div className="grid gap-3 md:grid-cols-2">
            {crm.zeroCostCampaigns.map((c: any) => (
              <div key={c.title} className="card p-4 space-y-1.5">
                <div className="text-sm font-bold text-white">{c.title}</div>
                <p className="text-xs leading-relaxed text-neutral-300">{c.detail}</p>
                <div className="text-[11px] text-emerald-300">{c.costEst}</div>
              </div>
            ))}
          </div>
        </div>

      {/* ===================== ADD/EDIT EMPLOYEE SHEET ===================== */}
      <Sheet open={!!empModal} onClose={() => setEmpModal(null)} label="Hồ sơ nhân sự" wide>
        {empModal && (
          <div className="grid gap-4 p-6 sm:grid-cols-2">
            <div className="flex items-center justify-between sm:col-span-2">
              <h3 className="text-lg font-bold">{empModal.id ? "Cập nhật hồ sơ nhân sự" : "Thêm nhân sự mới"}</h3>
              <button type="button" className="icon-btn" onClick={() => setEmpModal(null)}><X size={18} /></button>
            </div>
            <label className="text-xs text-muted">
              Họ và tên *
              <input className="input mt-1" value={empModal.full_name} onChange={(e) => setEmpModal({ ...empModal, full_name: e.target.value })} placeholder="VD: Nguyễn Văn An" />
            </label>
            <label className="text-xs text-muted">
              Số điện thoại
              <input className="input mt-1" value={empModal.phone} onChange={(e) => setEmpModal({ ...empModal, phone: e.target.value })} placeholder="09xx xxx xxx" />
            </label>
            <label className="text-xs text-muted">
              Vị trí công việc
              <select className="input mt-1" value={empModal.position} onChange={(e) => setEmpModal({ ...empModal, position: e.target.value })}>
                {Object.entries(POSITIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">
              Hình thức làm việc
              <select className="input mt-1" value={empModal.employment_type} onChange={(e) => setEmpModal({ ...empModal, employment_type: e.target.value })}>
                <option value="full_time">Toàn thời gian (Full-time)</option>
                <option value="part_time">Bán thời gian (Part-time)</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              Đơn giá lương giờ (₫/giờ)
              <input type="number" min={15000} step={1000} className="input mt-1" value={empModal.hourly_rate} onChange={(e) => setEmpModal({ ...empModal, hourly_rate: e.target.value })} />
            </label>
            {empModal.employment_type === "full_time" ? (
              <label className="text-xs text-muted">
                Lương cứng hàng tháng (₫/tháng)
                <input type="number" min={0} step={100000} className="input mt-1" value={empModal.monthly_base} onChange={(e) => setEmpModal({ ...empModal, monthly_base: e.target.value })} />
              </label>
            ) : (
              <div className="flex items-end pb-2 text-xs text-muted">Nhân sự Part-time tự động tính lương theo số giờ thực tế trên Lịch xếp ca.</div>
            )}
            <label className="text-xs text-muted">
              Ngày nhận việc
              <input type="date" className="input mt-1" value={String(empModal.hired_date || "").slice(0, 10)} onChange={(e) => setEmpModal({ ...empModal, hired_date: e.target.value })} />
            </label>
            {empModal.id && (
              <label className="text-xs text-muted">
                Trạng thái làm việc
                <select className="input mt-1" value={empModal.status} onChange={(e) => setEmpModal({ ...empModal, status: e.target.value })}>
                  <option value="active">Đang làm việc</option>
                  <option value="on_leave">Tạm nghỉ</option>
                  <option value="inactive">Đã nghỉ việc</option>
                </select>
              </label>
            )}
            <label className="text-xs text-muted sm:col-span-2">
              Ghi chú kỹ năng / lịch rảnh
              <textarea rows={2} className="input mt-1" value={empModal.notes} onChange={(e) => setEmpModal({ ...empModal, notes: e.target.value })} placeholder="VD: Làm tốt ca tối, có kinh nghiệm đứng line nướng..." />
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button type="button" className="btn-ghost flex-1" onClick={() => setEmpModal(null)}>Hủy</button>
              <button type="button" disabled={busy === "save_emp"} className="btn-primary flex-1" onClick={saveEmployee}>
                {busy === "save_emp" ? "Đang lưu..." : "Lưu hồ sơ nhân sự"}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

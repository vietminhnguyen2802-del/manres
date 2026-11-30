"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  QrCode, Plus, Printer, Download, Pencil, Trash2, Copy, ExternalLink,
  ReceiptText, CheckCircle2, Lock, Unlock, BellRing, Users, RefreshCw, X, UtensilsCrossed, CreditCard,
} from "lucide-react";
import { useApp } from "@/components/Providers";
import { OriginNotice } from "@/components/OriginNotice";
import { Sheet } from "@/components/ui";
import { SlidingTabs } from "@/components/Motion";
import { fmt } from "@/lib/i18n";

const ORDER_STATUS_VI: Record<string, { label: string; cls: string }> = {
  pending: { label: "Chờ xác nhận", cls: "bg-amber-500/20 text-amber-200" },
  confirmed: { label: "Đã nhận đơn", cls: "bg-sky-500/20 text-sky-200" },
  preparing: { label: "Bếp đang làm", cls: "bg-orange-500/20 text-orange-200" },
  serving: { label: "Đang phục vụ", cls: "bg-emerald-500/20 text-emerald-200" },
};

const REQ_TYPE_VI: Record<string, string> = {
  grill_replacement: "Thay vỉ nướng",
  charcoal: "Thêm than",
  utensils: "Thêm chén đũa",
  water: "Thêm nước lọc / đá",
  staff: "Gọi nhân viên",
  bill: "Yêu cầu tính tiền",
};

const J = (method: string, body?: unknown) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export function TablesQrManager() {
  const { t, toast } = useApp();
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [num, setNum] = useState("");
  const [cap, setCap] = useState(4);
  const [filter, setFilter] = useState<"all" | "occupied" | "free" | "disabled">("all");
  const [qr, setQr] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [editTable, setEditTable] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/tables");
    if (r.ok) {
      const j = await r.json();
      setRows(j.tables ?? []);
      setSummary(j.summary ?? null);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  const openDetail = async (tableId: number) => {
    const r = await fetch(`/api/admin/tables/${tableId}`);
    if (r.ok) setDetail(await r.json());
  };

  const add = async () => {
    if (!num.trim()) return;
    setBusy("add");
    try {
      const r = await fetch("/api/admin/tables", J("POST", { table_number: num, capacity: cap }));
      if (r.ok) {
        setNum("");
        setMsg("");
        toast(`Đã thêm bàn ${num.toUpperCase()}`);
        await load();
      } else {
        setMsg((await r.json().catch(() => ({}))).error || "Không thể thêm bàn.");
      }
    } finally {
      setBusy(null);
    }
  };

  const saveEdit = async () => {
    if (!editTable) return;
    setBusy("edit");
    try {
      const r = await fetch(
        `/api/admin/tables/${editTable.id}`,
        J("PUT", {
          table_number: editTable.table_number,
          capacity: Number(editTable.capacity),
          status: editTable.status,
        }),
      );
      if (r.ok) {
        toast(`Đã cập nhật bàn ${editTable.table_number}`);
        setEditTable(null);
        await load();
      } else {
        setMsg((await r.json().catch(() => ({}))).error || "Lỗi cập nhật.");
      }
    } finally {
      setBusy(null);
    }
  };

  const toggleStatus = async (x: any) => {
    const nextStatus = x.status === "active" ? "disabled" : "active";
    setBusy(`st-${x.id}`);
    try {
      const r = await fetch(`/api/admin/tables/${x.id}`, J("PUT", { status: nextStatus }));
      if (r.ok) {
        toast(`${x.table_number}: ${nextStatus === "active" ? "Đã mở hoạt động" : "Đã tạm khóa bàn"}`);
        await load();
      }
    } finally {
      setBusy(null);
    }
  };

  const del = async (x: any) => {
    if (!confirm(`${t("ad.confirmDelete")} ${x.table_number}?`)) return;
    await fetch(`/api/admin/tables/${x.id}`, J("DELETE"));
    toast(`Đã xóa bàn ${x.table_number}`);
    await load();
  };

  const showQr = async (x: any) => {
    const r = await fetch(`/api/admin/tables/${x.id}/qr`);
    if (r.ok) setQr(await r.json());
  };

  const rotatePin = async (x: any) => {
    if (!confirm(`Đổi mã PIN mới cho bàn ${x.table_number}? Khách đang nhập PIN cũ sẽ cần PIN mới.`)) return;
    const r = await fetch(`/api/admin/tables/${x.id}/pin`, J("POST"));
    if (r.ok) {
      toast(t("ad.pinRotated"));
      await load();
    }
  };

  const copyLink = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast(`Đã sao chép link gọi món bàn ${label}`);
    } catch {
      toast("Không thể tự động sao chép, vui lòng mở QR để lấy link.", "err");
    }
  };

  const closeTable = async (tableId: number, tableNumber: string) => {
    if (!confirm(`Xác nhận thanh toán toàn bộ đơn đang mở & trả bàn ${tableNumber}?`)) return;
    setBusy(`close-${tableId}`);
    try {
      const r = await fetch(`/api/admin/tables/${tableId}`, J("POST", { action: "close_table" }));
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        toast(j.message || `Đã trả bàn ${tableNumber}`);
        setDetail(null);
        await load();
      } else {
        toast(j.error || "Lỗi trả bàn", "err");
      }
    } finally {
      setBusy(null);
    }
  };

  const advanceOrder = async (tableId: number, orderId: string, status: string) => {
    setBusy(`ord-${orderId}`);
    try {
      const r = await fetch(`/api/admin/tables/${tableId}`, J("POST", { action: "advance_order", orderId, status }));
      if (r.ok) {
        await Promise.all([openDetail(tableId), load()]);
      }
    } finally {
      setBusy(null);
    }
  };

  const completeRequest = async (tableId: number, requestId: string) => {
    setBusy(`req-${requestId}`);
    try {
      const r = await fetch(`/api/admin/tables/${tableId}`, J("POST", { action: "complete_request", requestId }));
      if (r.ok) {
        await Promise.all([openDetail(tableId), load()]);
      }
    } finally {
      setBusy(null);
    }
  };

  const visibleRows = useMemo(() => {
    return rows.filter((x) => {
      if (filter === "occupied") return x.occupied && x.status === "active";
      if (filter === "free") return !x.occupied && x.status === "active";
      if (filter === "disabled") return x.status === "disabled";
      return true;
    });
  }, [rows, filter]);

  return (
    <div className="space-y-5" data-testid="tables-qr-manager">
      {/* Live Floor KPIs */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <div className="card p-4">
            <div className="text-xs text-muted">Sơ đồ bàn hiện tại</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-white">{summary.total} <span className="text-sm font-normal text-muted">bàn</span></div>
            <div className="mt-1 text-xs text-muted">{summary.disabled > 0 ? `${summary.disabled} bàn tạm khóa` : "100% bàn đang sẵn sàng"}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-muted">Đang có khách / Trống</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              <span className="text-primary">{summary.occupied}</span>
              <span className="mx-1.5 text-sm font-normal text-muted">/</span>
              <span className="text-emerald-300">{summary.free}</span>
            </div>
            <div className="mt-1 text-xs text-muted">Tự động làm mới mỗi 15 giây</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-muted">Tổng tạm tính đang mở</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-amber-300">{fmt(summary.totalRunningBill)}</div>
            <div className="mt-1 text-xs text-muted">Đơn chưa thanh toán tại các bàn</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-muted">Yêu cầu tại bàn (thay vỉ / gọi món)</div>
            <div className={`mt-1 text-2xl font-bold tabular-nums ${summary.totalOpenRequests > 0 ? "text-orange-300" : "text-white"}`}>
              {summary.totalOpenRequests}
            </div>
            <div className="mt-1 text-xs text-muted">Nhấn vào từng bàn để xử lý ngay</div>
          </div>
        </div>
      )}

      {/* Action Toolbar: Add Table + Printable Kits */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input !w-28 uppercase"
            placeholder="VD: T11"
            aria-label={t("ad.tableNumber")}
            value={num}
            onChange={(e) => setNum(e.target.value)}
            data-testid="table-number"
          />
          <input
            className="input !w-24"
            type="number"
            min={1}
            max={24}
            aria-label={t("ad.seats")}
            value={cap}
            onChange={(e) => setCap(+e.target.value)}
          />
          <button className="btn-primary btn-sm" disabled={!num.trim() || busy === "add"} onClick={add}>
            <Plus size={15} /> Thêm bàn
          </button>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" onClick={load} className="btn-ghost btn-sm" title="Làm mới sơ đồ bàn">
              <RefreshCw size={14} /> Làm mới
            </button>
            <Link href="/admin/qr" className="btn-ghost btn-sm" data-testid="print-all-qr">
              <Printer size={14} /> In tất cả QR
            </Link>
            <Link href="/admin/table-cards" className="btn-ghost btn-sm">
              <QrCode size={14} /> Thẻ đặt bàn
            </Link>
            <Link href="/admin/menu-cards" className="btn-ghost btn-sm">
              <UtensilsCrossed size={14} /> Poster Menu QR
            </Link>
          </div>
          {msg && <span className="w-full text-xs text-red-300">{msg}</span>}
        </div>

        {/* Status Filter Pills with GPU sliding highlight */}
        <div className="border-t border-line pt-3">
          <SlidingTabs
            variant="light"
            value={filter}
            onChange={setFilter}
            ariaLabel="Lọc trạng thái bàn"
            items={[
              { key: "all", label: `Tất cả (${rows.length})` },
              { key: "occupied", label: `Đang có khách (${rows.filter((x) => x.occupied && x.status === "active").length})` },
              { key: "free", label: `Bàn trống (${rows.filter((x) => !x.occupied && x.status === "active").length})` },
              { key: "disabled", label: `Tạm khóa (${rows.filter((x) => x.status === "disabled").length})` },
            ]}
          />
        </div>
      </div>

      {/* Live Floor Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visibleRows.map((x) => {
          const isDisabled = x.status === "disabled";
          return (
            <div
              key={x.id}
              data-testid={`table-card-${x.table_number}`}
              className={`card flex flex-col justify-between space-y-3 border-2 p-4 transition ${
                isDisabled
                  ? "border-white/10 opacity-65"
                  : x.occupied
                    ? "border-primary/70 bg-primary/[.05]"
                    : "border-emerald-500/25"
              }`}
            >
              <div className="space-y-2.5">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <b className="font-display text-2xl text-white">{x.table_number}</b>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                      <Users size={12} /> {x.capacity} chỗ
                      {x.active_guests > 0 && <span className="text-orange-200">· {x.active_guests} khách</span>}
                    </div>
                  </div>
                  <span
                    className={`chip ${
                      isDisabled
                        ? "bg-white/10 text-neutral-300"
                        : x.occupied
                          ? "bg-primary-strong text-white"
                          : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {isDisabled ? "Tạm khóa" : x.occupied ? "Có khách" : "Trống"}
                  </span>
                </div>

                {/* Live Bill & Requests */}
                <div className="rounded-xl border border-line bg-black/25 p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Tạm tính đang mở</span>
                    <b className={`tabular-nums ${x.running_bill > 0 ? "text-amber-300" : "text-neutral-400"}`}>
                      {x.running_bill > 0 ? fmt(x.running_bill) : "0₫"}
                    </b>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>{x.open_orders} đơn đang chạy</span>
                    <span className={x.open_requests > 0 ? "font-semibold text-orange-300" : ""}>
                      {x.open_requests > 0 ? `🔔 ${x.open_requests} yêu cầu` : "0 yêu cầu"}
                    </span>
                  </div>
                </div>

                {/* PIN Row */}
                <div className="flex items-center justify-between rounded-xl bg-black/25 px-3 py-1.5 text-xs">
                  <span className="text-muted">
                    PIN: <b className="ml-1 font-mono tracking-widest text-neutral-100" data-testid="table-pin">{x.pin}</b>
                  </span>
                  <button type="button" className="text-secondary hover:underline" onClick={() => rotatePin(x)} data-testid="rotate-pin">
                    Đổi PIN
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid={`inspect-table-${x.table_number}`}
                    onClick={() => openDetail(x.id)}
                    className={`btn-sm justify-center whitespace-nowrap !px-2.5 ${x.occupied ? "btn-primary" : "btn-ghost"}`}
                  >
                    <ReceiptText size={13} className="shrink-0" /> {x.occupied ? "Trả bàn" : "Chi tiết"}
                  </button>
                  <button type="button" className="btn-ghost btn-sm justify-center whitespace-nowrap !px-2.5" data-testid="qr-btn" onClick={() => showQr(x)}>
                    <QrCode size={13} className="shrink-0" /> Mã QR
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={x.menu_path}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost btn-sm flex-1 justify-center whitespace-nowrap !px-2.5 text-xs"
                    title="Mở giao diện gọi món như khách quét QR bàn này"
                  >
                    <ExternalLink size={12} className="shrink-0" /> Mở menu
                  </a>
                  <button
                    type="button"
                    className="icon-btn !h-8 !w-8"
                    title="Sao chép link gọi món"
                    onClick={() => copyLink(x.menu_url, x.table_number)}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn !h-8 !w-8"
                    title={isDisabled ? "Mở lại bàn" : "Tạm khóa bàn"}
                    disabled={busy === `st-${x.id}`}
                    onClick={() => toggleStatus(x)}
                  >
                    {isDisabled ? <Unlock size={13} className="text-emerald-300" /> : <Lock size={13} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn !h-8 !w-8"
                    aria-label={`Sửa ${x.table_number}`}
                    onClick={() => setEditTable({ ...x })}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn !h-8 !w-8 text-red-300"
                    aria-label={`Xóa ${x.table_number}`}
                    onClick={() => del(x)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ===================== LIVE TABLE DETAIL & CHECKOUT SHEET ===================== */}
      <Sheet open={!!detail} onClose={() => setDetail(null)} label={`Bàn ${detail?.table?.table_number ?? ""}`} wide>
        {detail && (
          <div className="space-y-5 p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-2xl font-bold">Bàn {detail.table.table_number}</h3>
                <p className="text-xs text-muted">
                  Sức chứa {detail.table.capacity} chỗ · PIN <b className="font-mono text-white">{detail.table.pin}</b> · Tổng tạm tính:{" "}
                  <b className="text-amber-300">{fmt(detail.runningBill)}</b>
                </p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDetail(null)}><X size={18} /></button>
            </div>

            {/* Active Service Requests */}
            {detail.activeRequests.length > 0 && (
              <div className="space-y-2">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-300">
                  <BellRing size={14} /> Yêu cầu phục vụ đang chờ ({detail.activeRequests.length})
                </h4>
                <div className="space-y-2">
                  {detail.activeRequests.map((req: any) => (
                    <div key={req.id} className="flex items-center justify-between rounded-xl border border-orange-500/30 bg-orange-500/10 px-3.5 py-2.5 text-sm">
                      <div>
                        <b className="text-white">{REQ_TYPE_VI[req.request_type] ?? req.request_type}</b>
                        <div className="text-xs text-muted">Trạng thái: {req.status}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy === `req-${req.id}`}
                        onClick={() => completeRequest(detail.table.id, req.id)}
                        className="btn-primary btn-sm text-xs"
                      >
                        <CheckCircle2 size={13} /> Đã xử lý
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Active Orders */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                Đơn hàng đang mở tại bàn ({detail.activeOrders.length})
              </h4>
              {detail.activeOrders.length === 0 ? (
                <div className="rounded-2xl border border-line bg-black/20 p-6 text-center text-sm text-muted">
                  Bàn hiện đang trống, chưa có đơn hàng nào đang mở.
                  <div className="mt-3 flex justify-center gap-2">
                    <a href={detail.menuPath} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
                      <ExternalLink size={14} /> Mở thử Menu gọi món cho bàn này
                    </a>
                  </div>
                </div>
              ) : (
                detail.activeOrders.map((ord: any) => {
                  const st = ORDER_STATUS_VI[ord.status] ?? { label: ord.status, cls: "bg-white/10 text-white" };
                  return (
                    <div key={ord.id} className="rounded-2xl border border-line bg-black/25 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <b className="font-mono text-sm text-white">{ord.id}</b>
                          <span className={`chip ${st.cls}`}>{st.label}</span>
                          <span className="text-xs text-muted">{ord.number_of_guests} khách</span>
                        </div>
                        <b className="text-base tabular-nums text-amber-300">{fmt(ord.total)}</b>
                      </div>
                      <ul className="divide-y divide-white/[.06] text-xs">
                        {ord.items.map((it: any) => (
                          <li key={it.id} className="flex justify-between py-1.5 text-neutral-200">
                            <span>
                              <b>{it.quantity}×</b> {it.name}
                              {it.is_ai_upsell && <span className="ml-1.5 rounded bg-primary/20 px-1.5 py-0.5 text-[10px] text-orange-300">Mia Upsell</span>}
                            </span>
                            <span className="tabular-nums text-muted">{fmt(it.unit_price * it.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {ord.status === "pending" && (
                          <button type="button" disabled={busy === `ord-${ord.id}`} onClick={() => advanceOrder(detail.table.id, ord.id, "preparing")} className="btn-ghost btn-sm text-xs">
                            Chuyển Bếp làm
                          </button>
                        )}
                        {ord.status === "preparing" && (
                          <button type="button" disabled={busy === `ord-${ord.id}`} onClick={() => advanceOrder(detail.table.id, ord.id, "serving")} className="btn-ghost btn-sm text-xs">
                            Đã lên món
                          </button>
                        )}
                        <button type="button" disabled={busy === `ord-${ord.id}`} onClick={() => advanceOrder(detail.table.id, ord.id, "completed")} className="btn-ghost btn-sm text-xs text-emerald-300">
                          Hoàn tất đơn này
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Checkout CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <div className="flex gap-2">
                <a href={detail.menuPath} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">
                  <ExternalLink size={14} /> Mở menu bàn
                </a>
                <button type="button" onClick={() => copyLink(detail.menuUrl, detail.table.table_number)} className="btn-ghost btn-sm">
                  <Copy size={14} /> Copy link
                </button>
              </div>
              {(detail.activeOrders.length > 0 || detail.activeRequests.length > 0) && (
                <button
                  type="button"
                  data-testid="close-table-btn"
                  disabled={busy === `close-${detail.table.id}`}
                  onClick={() => closeTable(detail.table.id, detail.table.table_number)}
                  className="btn-primary"
                >
                  <CreditCard size={16} /> Thanh toán {fmt(detail.runningBill)} & Trả bàn
                </button>
              )}
            </div>
          </div>
        )}
      </Sheet>

      {/* ===================== QR CODE SHEET ===================== */}
      <Sheet open={!!qr} onClose={() => setQr(null)} label={`QR ${qr?.table ?? ""}`}>
        {qr && (
          <div className="space-y-4 p-6 text-center">
            <h3 className="font-display text-3xl font-bold">{t("table")} {qr.table}</h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.dataUrl} alt={`QR ${qr.table}`} data-testid="qr-img" className="mx-auto w-64 rounded-2xl bg-white p-3" />
            <p className="text-sm">{t("ad.pinLabel")}: <b className="font-mono tracking-widest">{qr.pin}</b></p>
            <p className="break-all rounded-xl bg-black/25 px-3 py-2 text-xs text-muted">{qr.url}</p>
            <OriginNotice origin={qr.origin} source={qr.originSource} warning={qr.originWarning} compact />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-ghost" onClick={() => copyLink(qr.url, qr.table)}>
                <Copy size={15} /> Sao chép link
              </button>
              <a className="btn-ghost" href={qr.url} target="_blank" rel="noreferrer">
                <ExternalLink size={15} /> Mở thử menu
              </a>
              <button type="button" className="btn-ghost" onClick={() => setQr(null)}>{t("close")}</button>
              <a className="btn-primary" href={qr.dataUrl} download={`qr-${qr.table}.png`}>
                <Download size={15} /> Tải ảnh QR
              </a>
            </div>
          </div>
        )}
      </Sheet>

      {/* ===================== EDIT TABLE SHEET ===================== */}
      <Sheet open={!!editTable} onClose={() => setEditTable(null)} label="Chỉnh sửa bàn">
        {editTable && (
          <div className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Chỉnh sửa bàn {editTable.table_number}</h3>
              <button type="button" className="icon-btn" onClick={() => setEditTable(null)}><X size={18} /></button>
            </div>
            <label className="block text-xs text-muted">
              Mã bàn
              <input className="input mt-1 uppercase" value={editTable.table_number} onChange={(e) => setEditTable({ ...editTable, table_number: e.target.value })} />
            </label>
            <label className="block text-xs text-muted">
              Số chỗ ngồi
              <input type="number" min={1} max={24} className="input mt-1" value={editTable.capacity} onChange={(e) => setEditTable({ ...editTable, capacity: e.target.value })} />
            </label>
            <label className="block text-xs text-muted">
              Trạng thái bàn
              <select className="input mt-1" value={editTable.status} onChange={(e) => setEditTable({ ...editTable, status: e.target.value })}>
                <option value="active">Đang hoạt động</option>
                <option value="disabled">Tạm khóa (bảo trì / không dùng)</option>
              </select>
            </label>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost flex-1" onClick={() => setEditTable(null)}>Hủy</button>
              <button type="button" disabled={busy === "edit"} className="btn-primary flex-1" onClick={saveEdit}>Lưu thay đổi</button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, CheckCircle2, PackageCheck, Plus, Search, Send, Sparkles, Trash2, AlertTriangle, RefreshCw } from "lucide-react";
import { fmt } from "@/lib/i18n";
import { useApp } from "@/components/Providers";
import { SlidingTabs } from "@/components/Motion";

function errLabel(code?: string): string {
  if (code === "subscription_expired") return "Gói thuê bao đã hết hạn — AI nâng cao đang bị khóa.";
  if (code === "subscription_cancelled") return "Gói thuê bao đã bị thu hồi/hủy.";
  if (code === "quota_exceeded") return "Đã hết hạn mức lượt AI tháng này.";
  if (code === "feature_locked") return "Tính năng AI này yêu cầu gói Growth hoặc Chain Pro.";
  return code || "Không thực hiện được";
}

export function BomInventoryManager({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useApp();
  const [subTab, setSubTab] = useState<"bom" | "ledger" | "copilot">("bom");
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  // BOM Editor state
  const [q, setQ] = useState("");
  const [selectedPid, setSelectedPid] = useState<number | null>(null);
  const [newIng, setNewIng] = useState({ ingredient_name: "", unit: "gram", unit_qty: 150, unit_cost: 180 });

  // Stock reconciliation state
  const [stockForm, setStockForm] = useState({
    ingredient_name: "Ba chỉ bò Mỹ nhập khẩu",
    unit: "kg",
    opening_stock: 10,
    purchased_qty: 12,
    theoretical_used_qty: 14.5,
    closing_stock: 7.2,
    unit_cost: 195000,
  });

  // AI Inventory Copilot state
  const [chatMsgs, setChatMsgs] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/profit-engine/bom");
    if (r.ok) {
      const j = await r.json();
      setD(j);
      setSelectedPid((cur) => cur ?? j.products?.[0]?.id ?? null);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const products: any[] = d?.products ?? [];
  const filteredProds = useMemo(() => products.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())), [products, q]);
  const selectedProd = useMemo(() => products.find((p) => p.id === selectedPid) ?? products[0] ?? null, [products, selectedPid]);

  const callBom = async (payload: any, okMsg: string) => {
    setBusy(true);
    const r = await fetch("/api/admin/profit-engine/bom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return toast(errLabel(j.error), "err");
    toast(okMsg);
    await load();
    onChanged?.();
  };

  const addBomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProd || !newIng.ingredient_name.trim()) return;
    await callBom(
      { action: "add_bom_item", menu_item_id: selectedProd.id, ...newIng },
      `Đã thêm "${newIng.ingredient_name}" & tự cập nhật giá vốn món ${selectedProd.name}!`,
    );
    setNewIng({ ingredient_name: "", unit: "gram", unit_qty: 100, unit_cost: 100 });
  };

  const submitStock = async (e: React.FormEvent) => {
    e.preventDefault();
    await callBom({ action: "reconcile_stock", ...stockForm }, "Đã ghi sổ kiểm kê thực tế vs định mức BOM!");
  };

  const sendCopilot = async (msg: string) => {
    const text = msg.trim();
    if (!text || chatBusy) return;
    setChatInput("");
    setChatMsgs((m) => [...m, { role: "user", text }]);
    setChatBusy(true);
    const t0 = Date.now();
    const r = await fetch("/api/admin/profit-engine/bom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ai_chat", message: text }),
    });
    const j = await r.json().catch(() => ({}));
    if (Date.now() - t0 < 400) await new Promise((res) => setTimeout(res, 400));
    setChatBusy(false);
    setChatMsgs((m) => [...m, { role: "assistant", text: r.ok ? j.text : errLabel(j.error) }]);
  };

  if (!d) return <div className="skeleton h-64 rounded-3xl" />;

  // Live preview of reconciliation form
  const previewActual = Math.max(0, stockForm.opening_stock + stockForm.purchased_qty - stockForm.closing_stock);
  const previewVar = previewActual - stockForm.theoretical_used_qty;
  const previewWasteVnd = previewVar > 0 ? Math.round(previewVar * stockForm.unit_cost) : 0;

  return (
    <div className="space-y-5" data-testid="bom-inventory-panel">
      {/* Top KPI & Sub-Navigation */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs text-muted">Độ phủ định lượng BOM</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{d.summary.bomCoverageCount}/{d.summary.totalProductsCount} món</div>
          <div className="text-[11px] text-neutral-400">Tự động tính giá vốn &amp; trừ kho</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-muted">Thất thoát ghi nhận</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-red-300">{fmt(d.summary.totalWasted)}</div>
          <div className="text-[11px] text-neutral-400">{d.summary.highLossCount} dòng chênh lệch &gt;5%</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-muted">Ước tính cứu thất thoát</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-green-300">+{fmt(d.summary.totalSaved)}</div>
          <div className="text-[11px] text-neutral-400">So với hao hụt tươi trung bình 8%</div>
        </div>
        <div className="card flex flex-col justify-between p-4">
          <div className="text-xs text-muted">Cảnh báo tồn thấp</div>
          <div className={`text-xl font-bold ${d.summary.lowStockCount ? "text-amber-300" : "text-green-300"}`}>
            {d.summary.lowStockCount ? `${d.summary.lowStockCount} nguyên liệu cần nhập` : "Tồn kho ổn định"}
          </div>
          {d.missingBomProducts.length > 0 && (
            <button type="button" disabled={busy} onClick={() => callBom({ action: "generate_bom" }, `AI đã sinh BOM cho ${d.missingBomProducts.length} món còn thiếu!`)} className="btn-primary btn-sm mt-2">
              <Sparkles size={13} />AI sinh BOM {d.missingBomProducts.length} món thiếu
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs with GPU sliding highlight */}
      <SlidingTabs
        variant="amber"
        value={subTab}
        onChange={setSubTab}
        ariaLabel="Phân mục Kho và Định lượng BOM"
        items={[
          { key: "bom", label: "1. Định lượng món ăn (BOM Editor)" },
          { key: "ledger", label: "2. Sổ Kho, Kiểm kê & Dự báo nhập" },
          { key: "copilot", label: "3. Trợ lý ảo Kho & Định lượng", icon: Bot },
        ]}
      />

      {/* TAB 1: REAL RECIPE BOM EDITOR */}
      <div hidden={subTab !== "bom"} className="animate-panel-in grid gap-5 lg:grid-cols-[320px_1fr] [&>*]:min-w-0">
          <div className="card flex flex-col overflow-hidden p-4">
            <div className="relative mb-3">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input !min-h-[38px] !py-1.5 pl-9 text-xs" placeholder="Tìm món để chỉnh BOM…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
              {filteredProds.map((p) => {
                const active = selectedProd?.id === p.id;
                const fcHigh = (p.foodCostPct ?? 0) > 35;
                return (
                  <button key={p.id} type="button" onClick={() => setSelectedPid(p.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition ${active ? "bg-primary-strong text-white" : "bg-white/[.03] hover:bg-white/[.07]"}`}>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{p.name}</div>
                      <div className={`text-[11px] ${active ? "text-orange-100" : "text-muted"}`}>
                        Bán {fmt(p.price)} · {p.bomItems.length ? `${p.bomItems.length} NL` : "Chưa có BOM"}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${active ? "bg-black/25 text-white" : fcHigh ? "bg-danger/20 text-red-300" : p.bomItems.length ? "bg-success/15 text-green-300" : "bg-white/10 text-muted"}`}>
                      {p.foodCostPct != null ? `${p.foodCostPct}%` : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedProd && (
            <div className="card space-y-5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div>
                  <span className="eyebrow">{selectedProd.category_name}</span>
                  <h3 className="mt-0.5 text-xl font-bold">{selectedProd.name}</h3>
                  <p className="mt-1 text-xs text-muted">
                    Giá bán: <b className="text-white">{fmt(selectedProd.price)}</b> · Giá vốn BOM: <b className="text-secondary">{selectedProd.bomCost != null ? fmt(selectedProd.bomCost) : "Chưa có"}</b>
                    {selectedProd.foodCostPct != null && (
                      <> · Food Cost: <b className={selectedProd.foodCostPct > 35 ? "text-red-300" : "text-green-300"}>{selectedProd.foodCostPct}%</b></>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => callBom({ action: "generate_bom", productId: selectedProd.id }, `AI đã tạo định lượng chuẩn cho ${selectedProd.name}!`)} className="btn-ghost btn-sm">
                    <Sparkles size={14} />AI gợi ý BOM món này
                  </button>
                  {selectedProd.bomItems.length > 0 && (
                    <button type="button" disabled={busy} onClick={() => callBom({ action: "sync_product_cost", menu_item_id: selectedProd.id }, "Đã đồng bộ giá vốn BOM vào Thực đơn!")} className="btn-primary btn-sm">
                      <RefreshCw size={14} />Đồng bộ giá vốn
                    </button>
                  )}
                </div>
              </div>

              {/* Ingredients Table */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-xs">
                  <thead className="text-left uppercase text-muted">
                    <tr><th className="pb-2">Nguyên liệu</th><th className="text-right">Định lượng</th><th className="text-right">Đơn giá / ĐV</th><th className="text-right">Thành tiền</th><th /></tr>
                  </thead>
                  <tbody>
                    {selectedProd.bomItems.map((it: any) => (
                      <tr key={it.id} className="border-t border-line">
                        <td className="py-2.5 font-medium">
                          {it.ingredient_name}
                          {it.is_ai_generated && <span className="ml-1.5 chip bg-secondary/15 !px-1.5 text-[10px] text-secondary">AI</span>}
                        </td>
                        <td className="text-right tabular-nums">{it.unit_qty} {it.unit}</td>
                        <td className="text-right tabular-nums text-muted">{fmt(it.unit_cost)}</td>
                        <td className="text-right font-bold tabular-nums text-secondary">{fmt(it.line_cost)}</td>
                        <td className="text-right">
                          <button type="button" onClick={() => callBom({ action: "delete_bom_item", id: it.id }, "Đã xóa nguyên liệu khỏi BOM")} className="icon-btn !h-8 !w-8 text-red-300" aria-label="Xóa">
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!selectedProd.bomItems.length && (
                      <tr><td colSpan={5} className="py-6 text-center text-muted">Món này chưa có bảng định lượng. Thêm nguyên liệu bên dưới hoặc bấm &ldquo;AI gợi ý BOM món này&rdquo;.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Add Ingredient Form */}
              <form onSubmit={addBomItem} className="grid grid-cols-2 gap-2.5 rounded-2xl bg-black/25 p-4 text-xs sm:grid-cols-[minmax(0,1.5fr)_84px_88px_112px_auto] sm:items-end">
                <label className="col-span-2 min-w-0 text-muted sm:col-span-1">Tên nguyên liệu<input className="input mt-1 !min-h-[38px]" placeholder="VD: Thịt bò thăn…" value={newIng.ingredient_name} onChange={(e) => setNewIng({ ...newIng, ingredient_name: e.target.value })} required /></label>
                <label className="min-w-0 text-muted">Định lượng<input type="number" step="0.1" min="0.1" className="input mt-1 !min-h-[38px]" value={newIng.unit_qty} onChange={(e) => setNewIng({ ...newIng, unit_qty: +e.target.value })} required /></label>
                <label className="min-w-0 text-muted">Đơn vị
                  <select className="input mt-1 !min-h-[38px]" value={newIng.unit} onChange={(e) => setNewIng({ ...newIng, unit: e.target.value })}>
                    <option value="gram">gram</option><option value="ml">ml</option><option value="cái">cái</option><option value="kg">kg</option>
                  </select>
                </label>
                <label className="col-span-2 min-w-0 text-muted sm:col-span-1">Đơn giá (₫/ĐV)<input type="number" min="0" className="input mt-1 !min-h-[38px]" value={newIng.unit_cost} onChange={(e) => setNewIng({ ...newIng, unit_cost: +e.target.value })} required /></label>
                <button className="btn-primary col-span-2 !min-h-[38px] sm:col-span-1" disabled={busy}><Plus size={15} />Thêm</button>
              </form>
            </div>
          )}
      </div>

      {/* TAB 2: REAL INVENTORY LEDGER & RESTOCK FORECAST */}
      <div hidden={subTab !== "ledger"} className="animate-panel-in space-y-5">
          <div className="grid gap-5 xl:grid-cols-2">
            {/* Restock Forecast */}
            <div className="card space-y-3 p-5">
              <h3 className="flex items-center gap-2 font-semibold"><PackageCheck size={17} className="text-secondary" />Dự báo đặt hàng 3 ngày tới (Từ tốc độ bán 14 ngày)</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-muted"><tr><th className="pb-2">Nguyên liệu</th><th className="pb-2 text-right">Đã dùng 14d</th><th className="pb-2 text-right">Cần nhập 3d</th><th className="pb-2 text-right">Ước tính tiền</th></tr></thead>
                  <tbody>
                    {d.forecasts.map((f: any) => (
                      <tr key={f.ingredient} className="border-t border-line">
                        <td className="py-2 font-medium">{f.ingredient}<div className="text-[11px] text-muted">{f.dailyAvg} {f.unit}/ngày</div></td>
                        <td className="py-2 text-right tabular-nums">{f.used14d} {f.unit}</td>
                        <td className="py-2 text-right font-bold tabular-nums text-secondary">{f.suggestedNext3dOrder} {f.unit}</td>
                        <td className="py-2 text-right tabular-nums text-neutral-300">{fmt(f.estimatedPurchaseCost)}</td>
                      </tr>
                    ))}
                    {!d.forecasts.length && <tr><td colSpan={4} className="py-5 text-center text-muted">Chưa có dữ liệu tiêu hao 14 ngày gần đây.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Honest Stock-Take Form */}
            <form onSubmit={submitStock} className="card space-y-3 p-5">
              <h3 className="font-semibold">Phiếu Kiểm Kê Cuối Ca (Đối soát Thực tế vs BOM)</h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label className="col-span-2 text-muted">Nguyên liệu<input className="input mt-1" value={stockForm.ingredient_name} onChange={(e) => setStockForm({ ...stockForm, ingredient_name: e.target.value })} required /></label>
                <label className="text-muted">Tồn đầu ({stockForm.unit})<input type="number" step="0.1" className="input mt-1" value={stockForm.opening_stock} onChange={(e) => setStockForm({ ...stockForm, opening_stock: +e.target.value })} /></label>
                <label className="text-muted">Nhập thêm ({stockForm.unit})<input type="number" step="0.1" className="input mt-1" value={stockForm.purchased_qty} onChange={(e) => setStockForm({ ...stockForm, purchased_qty: +e.target.value })} /></label>
                <label className="text-muted">BOM lý thuyết ({stockForm.unit})<input type="number" step="0.1" className="input mt-1" value={stockForm.theoretical_used_qty} onChange={(e) => setStockForm({ ...stockForm, theoretical_used_qty: +e.target.value })} /></label>
                <label className="text-muted">Tồn cuối cân thực tế ({stockForm.unit})<input type="number" step="0.1" className="input mt-1" value={stockForm.closing_stock} onChange={(e) => setStockForm({ ...stockForm, closing_stock: +e.target.value })} /></label>
                <label className="col-span-2 text-muted">Đơn giá nhập (₫/{stockForm.unit})<input type="number" step="1000" className="input mt-1" value={stockForm.unit_cost} onChange={(e) => setStockForm({ ...stockForm, unit_cost: +e.target.value })} /></label>
              </div>
              <div className="rounded-xl bg-black/30 p-3 text-xs">
                Thực dùng: <b>{previewActual.toFixed(2)} {stockForm.unit}</b> · Chênh lệch vs BOM:{" "}
                <b className={previewVar > 0 ? "text-red-300" : "text-green-300"}>{previewVar > 0 ? `+${previewVar.toFixed(2)}` : previewVar.toFixed(2)} {stockForm.unit}</b>
                {previewWasteVnd > 0 && <> (Thất thoát <b className="text-red-300">{fmt(previewWasteVnd)}</b>)</>}
              </div>
              <button className="btn-primary w-full" disabled={busy}>Lưu phiếu kiểm kho vào CSDL</button>
            </form>
          </div>

          <div className="card overflow-x-auto p-5">
            <h3 className="mb-3 font-semibold">Sổ Kho &amp; Đối Soát Thất Thoát</h3>
            <table className="w-full min-w-[760px] text-xs">
              <thead className="text-left uppercase text-muted"><tr><th className="pb-2">Nguyên liệu</th><th className="text-right">Thực dùng</th><th className="text-right">BOM lý thuyết</th><th className="text-right">Chênh lệch</th><th className="text-right">Tồn cuối</th><th className="text-right">Thất thoát</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {d.inventoryLogs.map((l: any) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="py-2.5 font-medium">{l.ingredient_name} <span className="text-muted">({String(l.log_date).slice(0, 10)})</span></td>
                    <td className="text-right tabular-nums">{l.actualUsed} {l.unit}</td>
                    <td className="text-right tabular-nums">{l.theoretical_used_qty} {l.unit}</td>
                    <td className={`text-right tabular-nums font-semibold ${l.varianceQty > 0 ? "text-red-300" : "text-green-300"}`}>{l.varianceQty > 0 ? `+${l.varianceQty}` : l.varianceQty} ({l.variancePct}%)</td>
                    <td className="text-right tabular-nums">{l.closing_stock} {l.unit}</td>
                    <td className="text-right tabular-nums text-red-300">{fmt(l.wasted_cost)}</td>
                    <td>
                      {l.status === "low_stock" ? <span className="chip bg-warn/20 text-amber-200"><AlertTriangle size={11} />Sắp hết</span>
                        : l.status === "high_loss" ? <span className="chip bg-danger/20 text-red-200">Thất thoát cao</span>
                        : <span className="chip bg-success/15 text-green-300"><CheckCircle2 size={11} />Ổn định</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      </div>

      {/* TAB 3: AI INVENTORY COPILOT */}
      <div hidden={subTab !== "copilot"} className="animate-panel-in card flex flex-col overflow-hidden">
          <div className="border-b border-line px-5 py-3.5">
            <h3 className="flex items-center gap-2 font-bold"><Bot size={18} className="text-secondary" />Trợ lý ảo Kho &amp; Định lượng BOM</h3>
            <p className="text-xs text-muted">Hỏi trực tiếp về định mức nguyên liệu, lượng cần nhập 3 ngày tới và nguyên nhân thất thoát kho.</p>
          </div>
          <div className="max-h-[420px] min-h-[240px] space-y-3 overflow-y-auto p-5 text-sm">
            {!chatMsgs.length && <p className="text-xs text-muted">Chọn câu hỏi gợi ý bên dưới hoặc nhập câu hỏi của bạn…</p>}
            {chatMsgs.map((m, i) => (
              <div key={i} className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 animate-msg-in ${m.role === "user" ? "ml-auto bg-primary-strong text-white" : "bg-surface-2 text-neutral-200"}`}>
                {m.text}
              </div>
            ))}
            {chatBusy && (
              <div className="flex w-fit items-center gap-2.5 rounded-2xl bg-surface-2 px-4 py-2.5 animate-msg-in">
                <div className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="typing-dot" style={{ animationDelay: `${i * 180}ms` }} />)}</div>
                <span className="text-xs text-neutral-300">Trợ lý Kho đang kiểm tra sổ BOM &amp; tồn kho…</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-2.5">
            {["Hôm nay cần nhập bao nhiêu kg nguyên liệu?", "Nguyên liệu nào thất thoát nhiều nhất?", "Món nào vượt ngưỡng Food Cost do BOM?"].map((qText) => (
              <button key={qText} type="button" disabled={chatBusy} onClick={() => sendCopilot(qText)} className="pill-off !min-h-[32px] !px-3 !text-xs">{qText}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); sendCopilot(chatInput); }} className="flex gap-2 border-t border-line p-3">
            <input className="input" placeholder="Hỏi trợ lý kho & BOM…" value={chatInput} onChange={(e) => setChatInput(e.target.value)} />
            <button className="btn-primary !px-4" disabled={chatBusy || !chatInput.trim()}><Send size={16} /></button>
          </form>
      </div>
    </div>
  );
}

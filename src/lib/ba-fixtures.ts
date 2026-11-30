// DEV ONLY (NEXT_PUBLIC_BA_MOCK=1): fake /api/admin/ba/* responses so the Analyst tab renders without the C++ backend.
import type { ChatRes, Combo, ComboOptRes, Item, KpisRes, MenuClass, OptimizeRes, Overview, Plan, Proposal, SimRes } from "@/lib/ba";

type P = { id: number; name: string; group: string; kind: string; price: number; cost: number | null; demo?: boolean; w: number };
const PRODUCTS: P[] = [
  { id: 1, name: "Lẩu Thái Tomyum", group: "hotpot", kind: "hotpot", price: 189000, cost: 62000, w: 9 },
  { id: 2, name: "Lẩu nấm thanh đạm", group: "hotpot", kind: "hotpot", price: 169000, cost: 48000, w: 5 },
  { id: 3, name: "Ba chỉ bò Mỹ", group: "bbq", kind: "meat", price: 159000, cost: 78000, w: 12 },
  { id: 4, name: "Sườn heo ướp mật ong", group: "bbq", kind: "meat", price: 139000, cost: 52000, w: 8 },
  { id: 5, name: "Tôm sú nướng muối ớt", group: "bbq", kind: "seafood", price: 179000, cost: 96000, w: 4 },
  { id: 6, name: "Bạch tuộc sa tế", group: "bbq", kind: "seafood", price: 149000, cost: null, w: 3 },
  { id: 7, name: "Rau tổng hợp", group: "side", kind: "veg", price: 59000, cost: 14000, w: 10 },
  { id: 8, name: "Kim chi", group: "side", kind: "side", price: 29000, cost: 7000, demo: true, w: 7 },
  { id: 9, name: "Trà đào cam sả", group: "drink", kind: "drink", price: 45000, cost: 9000, w: 9 },
  { id: 10, name: "Kem trà xanh", group: "dessert", kind: "dessert", price: 39000, cost: null, w: 2 },
];
const COMBOS = [
  { id: 20, name: "Combo Lẩu Nướng 2 người", price: 459000, cost: null as number | null, comps: [[1, 1], [3, 1], [7, 1], [9, 2]], w: 6 },
  { id: 21, name: "Combo Gia đình 4 người", price: 899000, cost: null, comps: [[1, 1], [3, 2], [4, 1], [7, 2], [9, 4]], w: 4 },
  { id: 22, name: "Combo Hải sản", price: 599000, cost: null, comps: [[2, 1], [5, 1], [6, 1], [7, 1]], w: 3 },
];
const pById = (id: number) => PRODUCTS.find((p) => p.id === id);
const r1 = (x: number) => Math.round(x * 10) / 10;
const comboCost = (c: (typeof COMBOS)[number]) => c.cost ?? (c.comps.every(([id]) => pById(id)!.cost != null) ? c.comps.reduce((s, [id, q]) => s + pById(id)!.cost! * q, 0) : null);

function days(q: URLSearchParams): string[] {
  const n = { today: 1, "7d": 7, "30d": 30, month: 9, custom: 0 }[q.get("range") ?? "7d"] ?? 7;
  const end = q.get("range") === "custom" ? new Date(q.get("to")!) : new Date("2026-11-08");
  const start = q.get("range") === "custom" ? new Date(q.get("from")!) : new Date(end.getTime() - (n - 1) * 864e5);
  const out: string[] = [];
  for (let d = start.getTime(); d <= end.getTime() && out.length < 366; d += 864e5) out.push(new Date(d).toISOString().slice(0, 10));
  return out;
}
const scale = (q: URLSearchParams) => (q.get("data") === "real" ? 1 : q.get("data") === "demo" ? 3 : 4);

function overview(q: URLSearchParams): Overview {
  const ds = days(q), k = scale(q), label = { today: "Hôm nay", "7d": "7 ngày gần nhất", "30d": "30 ngày gần nhất", month: "Tháng này", custom: "Tùy chọn" }[q.get("range") as string] ?? "7 ngày gần nhất";
  const range = { key: (q.get("range") ?? "7d") as any, from: ds[0], to: ds[ds.length - 1], label };
  const usesDemo = q.get("data") !== "real";
  const missing = [{ field: "cost_price", message: "2/13 món chưa có giá vốn", productIds: [6, 10] }, { field: "inventory", message: "Chưa có dữ liệu tồn kho — hệ thống chưa quản lý kho, không thể tính hao hụt." }];
  if (q.get("range") === "today" && q.get("data") === "real")
    return { range, dataMode: "real", hasData: false, usesDemo: false, missing, kpi: { revenue: 0, cogs: null, grossProfit: null, grossMarginPct: null, orders: 0, avgOrderValue: 0, cogsCoveragePct: 0, cogsEstimated: false, vatExcluded: true }, bestCombo: null, daily: [], items: [], combos: [] };
  const n = ds.length;
  const items: Item[] = PRODUCTS.map((p) => {
    const qty = p.w * n * k, revenue = qty * p.price, cogs = p.cost == null ? null : qty * p.cost;
    return { productId: p.id, name: p.name, group: p.group, kind: p.kind, price: p.price, unitCost: p.cost, costIsDemo: !!p.demo, qty, revenue, cogs, grossProfit: cogs == null ? null : revenue - cogs, marginPct: p.cost == null ? null : r1(((p.price - p.cost) / p.price) * 100), unitProfit: p.cost == null ? null : p.price - p.cost, class: null };
  });
  const costed = items.filter((i) => i.unitCost != null), tot = costed.reduce((s, i) => s + i.qty, 0), avgUP = costed.reduce((s, i) => s + i.unitProfit! * i.qty, 0) / tot;
  costed.forEach((i) => { const hi = i.qty / tot >= 0.7 / costed.length, pr = i.unitProfit! >= avgUP; i.class = hi ? (pr ? "star" : "plowhorse") : pr ? "puzzle" : "dog"; });
  const combos: Combo[] = COMBOS.map((c) => {
    const qty = c.w * n * k, cost = comboCost(c), revenue = qty * c.price;
    return { productId: c.id, name: c.name, price: c.price, unitCost: cost, componentsRetail: c.comps.reduce((s, [id, x]) => s + pById(id)!.price * x, 0), components: c.comps.map(([id, x]) => ({ productId: id, name: pById(id)!.name, quantity: x, price: pById(id)!.price, unitCost: pById(id)!.cost })), qty, revenue, cogs: cost == null ? null : cost * qty, grossProfit: cost == null ? null : revenue - cost * qty, marginPct: cost == null ? null : r1(((c.price - cost) / c.price) * 100) };
  });
  const all = [...items, ...combos], revenue = all.reduce((s, i) => s + i.revenue, 0), withCost = all.filter((i) => i.cogs != null), cogs = withCost.reduce((s, i) => s + i.cogs!, 0);
  const coverage = r1((withCost.reduce((s, i) => s + i.revenue, 0) / revenue) * 100), orders = Math.round(revenue / 520000);
  const daily = ds.map((day, i) => { const f = 0.75 + 0.5 * Math.abs(Math.sin(i * 1.7 + 0.4)), rv = Math.round((revenue / n) * f), cg = Math.round((cogs / n) * f); return { day, revenue: rv, cogs: cg, grossProfit: rv - cg, orders: Math.round((orders / n) * f) }; });
  const best = combos.slice().sort((a, b) => b.revenue - a.revenue)[0];
  return { range, dataMode: (q.get("data") ?? "real") as any, hasData: true, usesDemo, missing, kpi: { revenue, cogs, grossProfit: revenue - cogs, grossMarginPct: r1(((revenue - cogs) / revenue) * 100), orders, avgOrderValue: Math.round(revenue / orders), cogsCoveragePct: coverage, cogsEstimated: true, vatExcluded: true }, bestCombo: { productId: best.productId, name: best.name, qty: best.qty, revenue: best.revenue, grossProfit: best.grossProfit }, daily, items, combos };
}

const kpis = (q: URLSearchParams): KpisRes => ({
  usesDemo: q.get("data") !== "real",
  kpis: [
    { key: "pricing_accuracy", name: "Độ chính xác tổng tiền", formula: "Số lần tính đúng / Tổng số lần kiểm thử × 100%", value: 100, unit: "%", status: "good", target: 100, n: 248, basis: "Lần kiểm thử 2026-11-09 10:00 VNT, 48 đơn + 200 giỏ tổng hợp", reason: "Mọi đơn tính lại khớp đến từng đồng." },
    { key: "budget_compliance", name: "Tuân thủ ngân sách combo", formula: "Số combo hợp lệ / Số combo kiểm × 100%", value: 97.5, unit: "%", status: "warn", target: 100, n: 160, basis: "Lưới 1–8 người × ngân sách 150.000–3.000.000đ", reason: "4 phương án vượt ngân sách do làm tròn phí dịch vụ." },
    { key: "selection_time", name: "Thời gian chọn món", formula: "Trung vị (giây) từ lúc mở bàn đến đơn đầu tiên", value: 312, unit: "s", status: "warn", target: 240, n: 41, basis: "41 phiên bàn có đơn, bỏ giá trị > 2 giờ", reason: "Khách dùng Mia chọn nhanh hơn 38%.", extra: { withMia: { n: 17, avgSec: 251, medianSec: 228 }, withoutMia: { n: 24, avgSec: 402, medianSec: 368 } } },
    { key: "gross_profit", name: "Lợi nhuận gộp", formula: "Doanh thu − Giá vốn", value: 41250000, unit: "VND", status: "good", target: 40000000, n: 312, basis: "Kỳ trước: 38.900.000đ", reason: "Tăng 6,0% so với kỳ trước." },
    { key: "gross_margin", name: "Biên lợi nhuận gộp", formula: "Lợi nhuận gộp / Doanh thu × 100%", value: 52.4, unit: "%", status: "warn", target: 60, n: 312, basis: "Tham khảo ngành lẩu nướng 60–70%", reason: "Hải sản và combo gia đình kéo biên xuống." },
    { key: "avg_order_value", name: "Giá trị đơn trung bình", formula: "Doanh thu / Số đơn", value: null, unit: "VND", status: "no_data", target: null, n: 3, basis: "Cần ít nhất 5 đơn", reason: "Chưa đủ đơn trong kỳ để đánh giá." },
  ],
  priorities: [
    { key: "gross_margin", why: "Biên gộp 52,4% thấp hơn mức tham khảo 60%.", target: "≥ 60,0%", basis: "Food cost ngành 30–40%" },
    { key: "selection_time", why: "Khách không dùng Mia mất trung vị 6 phút để chọn món.", target: "≤ 4 phút", basis: "Trung vị nhóm dùng Mia: 228 giây" },
    { key: "budget_compliance", why: "Một số combo đề xuất vượt ngân sách.", target: "100%", basis: "Lần kiểm thử gần nhất" },
  ],
  lastTestRun: { id: 3, at: "2026-11-09T10:00:00+07:00", pricing: { tested: 248, passed: 248 }, budget: { tested: 160, passed: 156 } },
});

let seq = 1;
const proposals: Record<string, Proposal> = {};
function optimize(q: URLSearchParams): OptimizeRes {
  const ov = overview(q), mk = (p: Omit<Proposal, "id" | "status">): Proposal => { const id = `BAP-${String(seq++).padStart(4, "0")}`; return (proposals[id] = { ...p, id, status: "pending" }); };
  const list = [
    mk({ type: "combo_reprice", title: "Tăng giá Combo Gia đình 4 người", problem: "Doanh thu cao nhưng biên thấp hơn trung vị các combo.", evidence: ["Doanh thu 7 ngày: 25.172.000đ", "Biên 38,2% (trung vị combo 55,0%)"], proposal: "Tăng giá từ 899.000đ lên 949.000đ.", change: { productId: 21, newPrice: 949000 }, expected: { cost: 15848000, revenue: 26572000, grossProfit: 10724000, deltaGrossProfit: 1400000, assumptions: ["Giữ nguyên sản lượng kỳ hiện tại", "Chưa có dữ liệu co giãn giá"] }, customerImpact: "medium", impactNote: "Tăng 5,6%, vẫn rẻ hơn gọi lẻ 13%." }),
    mk({ type: "combo_swap", title: "Đổi sườn heo sang ba chỉ bò trong Combo Gia đình", problem: "Sườn heo có lãi/đơn vị thấp hơn món cùng loại.", evidence: ["Lãi/đơn vị sườn: 87.000đ", "Lãi/đơn vị ba chỉ bò: 81.000đ"], proposal: "Bỏ 1 Sườn heo ướp mật ong, thêm 1 Ba chỉ bò Mỹ.", change: { comboId: 21, removeProductId: 4, addProductId: 3, quantity: 1 }, expected: { cost: 16600000, revenue: 25172000, grossProfit: 8572000, deltaGrossProfit: -168000, assumptions: ["Giữ nguyên sản lượng kỳ hiện tại"] }, customerImpact: "low", impactNote: "Khách thường đánh giá bò cao hơn heo." }),
    mk({ type: "promote_item", title: "Quảng bá Lẩu nấm thanh đạm", problem: "Món lãi cao nhưng bán ít (Câu đố).", evidence: ["Biên 71,6%", "Chỉ chiếm 5% lượt gọi lẩu"], proposal: "Bật cờ Bếp đề xuất để hiện ở trang chủ và Mia.", change: { productId: 2, is_recommended: true }, expected: { cost: 0, revenue: 0, grossProfit: 0, deltaGrossProfit: 0, assumptions: ["Chưa ước tính được mức tăng sản lượng"] }, customerImpact: "low", impactNote: "Không đổi giá." }),
    mk({ type: "new_combo", title: "Combo mới: Nướng Bò & Lẩu Thái 3 người", problem: "Chưa có combo cho nhóm 3 người.", evidence: ["28% bàn có 3 khách", "Ba chỉ bò là món Ngôi sao"], proposal: "Tạo combo 3 người, giá 649.000đ.", change: { name: "Combo Nướng Bò & Lẩu Thái 3 người", price: 649000, items: [{ productId: 1, quantity: 1 }, { productId: 3, quantity: 2 }, { productId: 7, quantity: 1 }, { productId: 9, quantity: 3 }] }, expected: { cost: 259000, revenue: 649000, grossProfit: 390000, deltaGrossProfit: 390000, assumptions: ["Ước tính cho 1 combo bán ra", "Combo tạo ở trạng thái ẩn"] }, customerImpact: "low", impactNote: "Thêm lựa chọn, không thay đổi món cũ." }),
    mk({ type: "review_cost", title: "Kiểm tra giá vốn Tôm sú nướng", problem: "Biên 46,4%, thấp nhất nhóm nướng.", evidence: ["Giá vốn 96.000đ / giá bán 179.000đ"], proposal: "Rà soát nhà cung cấp hoặc định lượng khẩu phần.", change: { productId: 5 }, expected: { cost: 0, revenue: 0, grossProfit: 0, deltaGrossProfit: 0, assumptions: ["Chỉ để thông tin"] }, customerImpact: "low", impactNote: "Không ảnh hưởng khách." }),
  ];
  const by = (c: MenuClass) => ov.items.filter((i) => i.class === c).map((i) => i.productId);
  return { usesDemo: ov.usesDemo, proposals: list, menu: { star: by("star"), plowhorse: by("plowhorse"), puzzle: by("puzzle"), dog: by("dog") }, topSellers: ov.items.slice().sort((a, b) => b.qty - a.qty).slice(0, 3).map((i) => i.productId), highMargin: ov.items.filter((i) => i.marginPct != null).sort((a, b) => b.marginPct! - a.marginPct!).slice(0, 3).map((i) => i.productId), slowMovers: ov.items.slice().sort((a, b) => a.qty - b.qty).slice(0, 3).map((i) => i.productId), missing: ov.missing.filter((m) => m.field === "cost_price") };
}

function comboPlans(b: { budget: number; people: number; mode: string }): ComboOptRes {
  const plans: Plan[] = [0, 1, 2].map((v) => {
    const its = [[v === 2 ? 2 : 1, 1], [v === 1 ? 4 : 3, Math.max(1, Math.ceil(b.people / 2))], [7, 1], [9, b.people]].map(([id, quantity]) => ({ productId: id, name: pById(id)!.name, quantity, price: pById(id)!.price, unitCost: pById(id)!.cost }));
    const price = its.reduce((s, i) => s + i.price * i.quantity, 0), cogs = its.reduce((s, i) => s + (i.unitCost ?? 0) * i.quantity, 0);
    return { items: its, price, cogs, grossProfit: price - cogs, marginPct: r1(((price - cogs) / price) * 100), withinBudget: price <= b.budget };
  }).filter((p) => p.withinBudget);
  return { feasible: plans.length > 0, plans, excluded: [{ productId: 6, reason: "no_cost" }, { productId: 10, reason: "no_cost" }] };
}

function simulate(b: { productId: number; newPrice?: number; pricePct?: number }): SimRes | { status: number; error: string; missing: unknown } {
  const p = pById(b.productId) ?? (() => { const c = COMBOS.find((x) => x.id === b.productId); return c && { id: c.id, name: c.name, price: c.price, cost: comboCost(c), w: c.w } as P; })();
  if (!p) return { status: 404, error: "not_found", missing: [] };
  if (p.cost == null) return { status: 422, error: "Món chưa có giá vốn", missing: [{ field: "cost_price", message: `${p.name} chưa có giá vốn`, productIds: [p.id] }] };
  const np = b.newPrice ?? Math.round((p.price * (1 + (b.pricePct ?? 0) / 100)) / 1000) * 1000, qty = p.w * 7;
  const m = (price: number) => ({ revenue: price * qty, cogs: p.cost! * qty, grossProfit: (price - p.cost!) * qty, marginPct: r1(((price - p.cost!) / price) * 100) });
  const before = m(p.price), after = m(np);
  return { productId: p.id, name: p.name, oldPrice: p.price, newPrice: np, qty, before, after, delta: { revenue: after.revenue - before.revenue, grossProfit: after.grossProfit - before.grossProfit }, assumptions: ["Giữ nguyên sản lượng kỳ hiện tại", "Chưa có dữ liệu co giãn giá theo nhu cầu"] };
}

function chat(b: { message: string }): ChatRes {
  const m = b.message.toLowerCase(), ov = overview(new URLSearchParams("range=7d&data=real"));
  if (/lời|lãi|lợi nhuận/.test(m) && /hôm nay|bao nhiêu/.test(m))
    return { provider: "demo", text: `Hôm nay (dữ liệu thật): doanh thu ${ov.daily.at(-1)!.revenue.toLocaleString("vi-VN")}đ, lợi nhuận gộp ${ov.daily.at(-1)!.grossProfit!.toLocaleString("vi-VN")}đ.`, toolCalls: [{ name: "get_overview", args: { range: "today", data: "real" } }], data: { tables: [{ title: "Tổng quan hôm nay", columns: ["Chỉ số", "Giá trị"], rows: [["Doanh thu", ov.daily.at(-1)!.revenue], ["Giá vốn", ov.daily.at(-1)!.cogs], ["Lợi nhuận gộp", ov.daily.at(-1)!.grossProfit], ["Số đơn", ov.daily.at(-1)!.orders]] }] } };
  if (/món nào/.test(m))
    return { provider: "demo", text: "Top 3 món theo lợi nhuận gộp 7 ngày qua:", toolCalls: [{ name: "get_item_profit", args: { sort: "grossProfit", limit: 3 } }], data: { tables: [{ title: "Món lợi nhuận cao nhất", columns: ["Món", "SL", "Lãi gộp", "Biên %"], rows: ov.items.filter((i) => i.grossProfit != null).sort((a, b) => b.grossProfit! - a.grossProfit!).slice(0, 3).map((i) => [i.name, i.qty, i.grossProfit, i.marginPct]) }] } };
  if (/ngân sách|combo nào nên/.test(m)) { const r = comboPlans({ budget: 500000, people: 2, mode: "both" }); return { provider: "demo", text: `Với ngân sách 500.000đ cho 2 người, có ${r.plans.length} phương án lãi gộp tốt nhất:`, toolCalls: [{ name: "optimize_combo", args: { budget: 500000, people: 2, mode: "both" } }], data: { plans: r.plans } }; }
  if (/thực đơn|đề xuất|combo mới|áp dụng/.test(m)) { const o = optimize(new URLSearchParams("range=7d&data=real")); return { provider: "demo", text: "Đây là các đề xuất đang chờ duyệt. Mình không tự áp dụng — bạn bấm Áp dụng ở mục Tối ưu để xác nhận.", toolCalls: [{ name: "get_proposals", args: {} }], data: { proposals: o.proposals.slice(0, 2) } }; }
  return { provider: "demo", text: "Mình chưa hiểu câu hỏi. Bạn thử: \"hôm nay lời bao nhiêu\", \"món nào lợi nhuận cao nhất\", \"ngân sách 500.000 nên đề xuất combo nào\".", toolCalls: [], data: {} };
}

const adminProducts = () => [...PRODUCTS.map((p) => ({ id: p.id, name: p.name, name_en: "", price: p.price, category_id: 1, category_name: p.group, kind: p.kind, protein: "none", is_available: true, is_best_seller: p.w > 8, is_recommended: false, spicy_level: 0, image_url: "", cost_price: p.cost, cost_is_demo: !!p.demo })), ...COMBOS.map((c) => ({ id: c.id, name: c.name, name_en: "", price: c.price, category_id: 2, category_name: "combo", kind: "combo", protein: "none", is_available: true, is_best_seller: false, is_recommended: false, spicy_level: 0, image_url: "", cost_price: null, cost_is_demo: false }))];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
export function installBaMock() {
  const real = window.fetch.bind(window);
  // Falls back to fixtures only when the real backend is absent (static preview without the C++ server).
  const fallback = async (input: RequestInfo | URL, init: RequestInit | undefined, body: () => unknown) => { try { const r = await real(input, init); if (r.ok) return r; } catch {} return json(body()); };
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href), p = u.pathname, q = u.searchParams;
    const b = init?.body ? JSON.parse(String(init.body)) : {};
    await new Promise((r) => setTimeout(r, 250));
    if (p === "/api/auth/me") return fallback(input, init, () => ({ user: { id: 1, name: "Quản lý (mock)", email: "admin@mock", role: "admin" } }));
    if (p === "/api/admin/products" && (!init?.method || init.method === "GET")) return fallback(input, init, () => ({ products: adminProducts() }));
    if (p === "/api/session") return fallback(input, init, () => ({ table: null, pinRequired: false }));
    if (p === "/api/admin/categories") return fallback(input, init, () => ({ categories: [{ id: 1, name: "Món lẻ" }, { id: 2, name: "Combo" }] }));
    if (!p.startsWith("/api/admin/ba/")) return real(input, init);
    if (p.endsWith("/overview")) return json(overview(q));
    if (p.endsWith("/kpis")) return json(kpis(q));
    if (p.endsWith("/kpis/run-tests")) return json({ run: { id: 4, at: new Date().toISOString(), pricing: { tested: 248, passed: 247, pct: 99.6, failures: [{ orderId: 1182, expected: 1254000, stored: 1253000 }] }, budget: { tested: 160, passed: 160, pct: 100, failures: [] } } });
    if (p.endsWith("/optimize")) return json(optimize(q));
    if (p.endsWith("/optimize/combo")) return json(comboPlans(b));
    if (p.endsWith("/simulate")) { const r = simulate(b); return "status" in r ? json(r, r.status) : json(r); }
    if (p.endsWith("/chat")) return json(chat(b));
    if (p.endsWith("/demo-data")) return json({ ok: true, counts: b.action === "clear" ? { orders: 0, timings: 0, costs: 0 } : { orders: 750, timings: 420, costs: 2 } });
    const m = p.match(/\/proposals\/([^/]+)\/(apply|reject)$/);
    if (m) {
      const x = proposals[decodeURIComponent(m[1])];
      if (!x) return json({ error: "not_found" }, 404);
      if (m[2] === "apply" && b.confirm !== true) return json({ error: "confirm_required" }, 400);
      if (x.type === "review_cost") return json({ error: "not_applicable" }, 400);
      if (x.status !== "pending") return json({ error: "Đề xuất không còn chờ duyệt", proposal: x }, 409);
      if (x.type === "combo_swap") { x.status = "stale"; return json({ error: "Dữ liệu gốc đã thay đổi, đề xuất đã cũ", proposal: x }, 409); }
      x.status = m[2] === "apply" ? "applied" : "rejected";
      return json({ ok: true, proposal: x });
    }
    if (p.endsWith("/proposals")) return json({ proposals: Object.values(proposals) });
    return json({ error: "mock: unknown route" }, 404);
  };
}

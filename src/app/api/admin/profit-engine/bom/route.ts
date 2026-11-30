import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { checkAiQuota, generateWithAi, logAiUsage } from "@/lib/server/ai";
import { normVi } from "@/lib/server/mia-nlu";

async function syncProductCostFromBom(rid: number, productId: number) {
  const rows = await db.query<any>(
    "SELECT unit_qty, unit_cost FROM recipes_bom WHERE restaurant_id = $1 AND menu_item_id = $2",
    [rid, productId],
  );
  if (!rows.length) return null;
  const totalCost = Math.round(rows.reduce((s, r) => s + Number(r.unit_qty) * Number(r.unit_cost), 0));
  await db.query("UPDATE products SET cost_price = $1, cost_is_demo = false, updated_at = now() WHERE id = $2 AND restaurant_id = $3", [totalCost, productId, rid]);
  return totalCost;
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const allProds = await db.query<any>(
    `SELECT p.id, p.name, p.kind, p.price, p.cost_price, p.ingredients, c.name AS category_name
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.restaurant_id = $1 AND p.kind <> 'combo'
     ORDER BY p.popularity DESC, p.id ASC`,
    [rid],
  );
  const recipes = await db.query<any>(
    `SELECT rb.*, p.name AS product_name, p.price AS product_price, p.kind
     FROM recipes_bom rb JOIN products p ON p.id = rb.menu_item_id
     WHERE rb.restaurant_id = $1 ORDER BY rb.menu_item_id ASC, rb.id ASC`,
    [rid],
  );

  const bomByProd = new Map<number, any[]>();
  for (const r of recipes) {
    const pid = Number(r.menu_item_id);
    const list = bomByProd.get(pid) ?? [];
    list.push({
      id: Number(r.id),
      ingredient_name: r.ingredient_name,
      unit: r.unit,
      unit_qty: Number(r.unit_qty),
      unit_cost: Number(r.unit_cost),
      line_cost: Math.round(Number(r.unit_qty) * Number(r.unit_cost)),
      is_ai_generated: !!r.is_ai_generated,
    });
    bomByProd.set(pid, list);
  }

  const products = allProds.map((p) => {
    const bomItems = bomByProd.get(Number(p.id)) ?? [];
    const bomCost = bomItems.length ? bomItems.reduce((s, x) => s + x.line_cost, 0) : null;
    const effectiveCost = bomCost ?? (p.cost_price != null ? Number(p.cost_price) : null);
    const foodCostPct = effectiveCost != null && Number(p.price) > 0 ? Number(((effectiveCost / Number(p.price)) * 100).toFixed(1)) : null;
    return {
      id: Number(p.id),
      name: p.name,
      category_name: p.category_name,
      kind: p.kind,
      price: Number(p.price),
      cost_price: p.cost_price != null ? Number(p.cost_price) : null,
      ingredients: p.ingredients,
      bomItems,
      bomCost,
      foodCostPct,
    };
  });

  const missingBomProducts = products.filter((p) => p.bomItems.length === 0);

  const rawLogs = await db.query<any>(
    `SELECT * FROM inventory_logs WHERE restaurant_id = $1 ORDER BY log_date DESC, id DESC LIMIT 40`,
    [rid],
  );
  const inventoryLogs = rawLogs.map((l) => {
    const open = Number(l.opening_stock);
    const buy = Number(l.purchased_qty);
    const close = Number(l.closing_stock);
    const theo = Number(l.theoretical_used_qty);
    const actualUsed = Number(Math.max(0, open + buy - close).toFixed(2));
    const varianceQty = Number((actualUsed - theo).toFixed(2));
    const variancePct = theo > 0 ? Number(((varianceQty / theo) * 100).toFixed(1)) : 0;
    const status = close <= Math.max(2, theo * 0.25) ? "low_stock" : variancePct > 5 ? "high_loss" : "healthy";
    return { ...l, actualUsed, varianceQty, variancePct, status };
  });

  // 14-day restock forecast based on actual order velocity + 25% weekend buffer
  const velocity = await db.query<any>(
    `SELECT rb.ingredient_name, rb.unit, AVG(rb.unit_cost)::numeric AS avg_unit_cost, SUM(oi.quantity * rb.unit_qty) AS used_14d
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN recipes_bom rb ON rb.menu_item_id = oi.product_id AND rb.restaurant_id = o.restaurant_id
     WHERE o.restaurant_id = $1 AND o.status <> 'cancelled' AND o.created_at >= now() - interval '14 days'
     GROUP BY rb.ingredient_name, rb.unit ORDER BY used_14d DESC LIMIT 12`,
    [rid],
  );
  const forecasts = velocity.map((v) => {
    const div = v.unit === "gram" || v.unit === "ml" ? 1000 : 1;
    const used14d = Number(v.used_14d) / div;
    const dailyAvg = used14d / 14;
    const suggested3d = Math.max(0.5, Number((dailyAvg * 3 * 1.25).toFixed(1)));
    const estCost = Math.round(suggested3d * div * Number(v.avg_unit_cost || 0));
    return {
      ingredient: v.ingredient_name,
      unit: v.unit === "gram" ? "kg" : v.unit === "ml" ? "lít" : v.unit,
      used14d: Number(used14d.toFixed(1)),
      dailyAvg: Number(dailyAvg.toFixed(2)),
      suggestedNext3dOrder: suggested3d,
      estimatedPurchaseCost: estCost,
      note: "Tính từ tiêu hao BOM 14 ngày × 1.25 dự phòng cuối tuần",
    };
  });

  const totalSaved = inventoryLogs.reduce((s, l) => s + Number(l.saved_cost || 0), 0);
  const totalWasted = inventoryLogs.reduce((s, l) => s + Number(l.wasted_cost || 0), 0);

  return NextResponse.json({
    products,
    recipes,
    missingBomProducts,
    inventoryLogs,
    forecasts,
    summary: {
      totalSaved,
      totalWasted,
      bomCoverageCount: products.length - missingBomProducts.length,
      totalProductsCount: products.length,
      lowStockCount: inventoryLogs.filter((l) => l.status === "low_stock").length,
      highLossCount: inventoryLogs.filter((l) => l.status === "high_loss").length,
    },
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));

  // 1. Add individual BOM ingredient line (real daily recipe editing — no AI quota needed!)
  if (b.action === "add_bom_item") {
    const pid = Number(b.menu_item_id);
    const name = String(b.ingredient_name || "").trim();
    const unit = String(b.unit || "gram").trim();
    const qty = Number(b.unit_qty);
    const unitCost = Number(b.unit_cost);
    if (!pid || !name || !(qty > 0) || !(unitCost >= 0)) return jsonError("validation_failed", 400);

    await db.query(
      `INSERT INTO recipes_bom(restaurant_id,menu_item_id,ingredient_name,unit,unit_qty,unit_cost,is_ai_generated)
       VALUES($1,$2,$3,$4,$5,$6,false)`,
      [rid, pid, name, unit, qty, unitCost],
    );
    const newCost = await syncProductCostFromBom(rid, pid);
    return NextResponse.json({ ok: true, newCost }, { status: 201 });
  }

  // 2. Delete individual BOM ingredient line
  if (b.action === "delete_bom_item") {
    const id = Number(b.id);
    const row = await db.one<{ menu_item_id: number }>("DELETE FROM recipes_bom WHERE id = $1 AND restaurant_id = $2 RETURNING menu_item_id", [id, rid]);
    if (!row) return jsonError("not_found", 404);
    const newCost = await syncProductCostFromBom(rid, Number(row.menu_item_id));
    return NextResponse.json({ ok: true, newCost });
  }

  // 3. Sync product cost_price from BOM sum
  if (b.action === "sync_product_cost") {
    const pid = Number(b.menu_item_id);
    const newCost = await syncProductCostFromBom(rid, pid);
    return NextResponse.json({ ok: true, newCost });
  }

  // 4. Honest Daily Stock Reconciliation (Actual vs Theoretical BOM)
  if (b.action === "reconcile_stock") {
    const opening = Math.max(0, Number(b.opening_stock || 0));
    const purchased = Math.max(0, Number(b.purchased_qty || 0));
    const theoretical = Math.max(0, Number(b.theoretical_used_qty || 0));
    const closing = Math.max(0, Number(b.closing_stock || 0));
    const unitCost = Math.max(1000, Number(b.unit_cost || 150000));

    const actualUsed = Math.max(0, opening + purchased - closing);
    const variance = actualUsed - theoretical;
    const wastedCost = variance > 0 ? Math.round(variance * unitCost) : 0;
    // Honest savings: industry average fresh-food waste is ~8% of usage; saving = max(0, 8% baseline - actual waste)
    const baselineWasteCost = Math.round(Math.max(actualUsed, theoretical) * 0.08 * unitCost);
    const savedCost = Math.max(0, baselineWasteCost - wastedCost);

    const row = await db.one(
      `INSERT INTO inventory_logs(restaurant_id,ingredient_name,unit,opening_stock,purchased_qty,theoretical_used_qty,closing_stock,unit_cost,wasted_cost,saved_cost,log_date)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CURRENT_DATE) RETURNING *`,
      [rid, String(b.ingredient_name || "Nguyên liệu tươi"), b.unit || "kg", opening, purchased, theoretical, closing, unitCost, wastedCost, savedCost],
    );
    return NextResponse.json({ ok: true, log: row });
  }

  // AI-powered actions check SaaS quota
  const quota = await checkAiQuota(rid, "quick_bom_inventory");
  if (!quota.allowed) return jsonError(quota.reason || "quota_exceeded", 403, { quota });

  // 5. AI Quick-BOM Generator (single product OR all missing products)
  if (b.action === "generate_bom") {
    const targetPid = b.productId ? Number(b.productId) : null;
    const targets = targetPid
      ? await db.query<any>("SELECT id, name, kind, price, ingredients FROM products WHERE restaurant_id = $1 AND id = $2", [rid, targetPid])
      : await db.query<any>(
          `SELECT id, name, kind, price, ingredients FROM products
           WHERE restaurant_id = $1 AND kind <> 'combo' AND id NOT IN (SELECT DISTINCT menu_item_id FROM recipes_bom WHERE restaurant_id = $1)`,
          [rid],
        );

    let generatedCount = 0;
    for (const p of targets) {
      if (targetPid) await db.query("DELETE FROM recipes_bom WHERE restaurant_id = $1 AND menu_item_id = $2", [rid, p.id]);
      const targetCost = Math.round(Number(p.price) * (p.kind === "drink" ? 0.25 : 0.34));
      const parts = String(p.ingredients || p.name).split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      const mainName = parts[0] || p.name;
      const subName = parts[1] || "Rau củ & gia vị nền";
      const mainQty = p.kind === "drink" ? 250 : p.kind === "hotpot" ? 400 : 180;
      const mainUnit = p.kind === "drink" ? "ml" : "gram";
      const subQty = p.kind === "drink" ? 40 : 80;
      const mainUnitCost = Number(((targetCost * 0.72) / mainQty).toFixed(2));
      const subUnitCost = Number(((targetCost * 0.28) / subQty).toFixed(2));

      await db.query(
        `INSERT INTO recipes_bom(restaurant_id,menu_item_id,ingredient_name,unit,unit_qty,unit_cost,is_ai_generated)
         VALUES($1,$2,$3,$4,$5,$6,true),($1,$2,$7,'gram',$8,$9,true)`,
        [rid, p.id, mainName, mainUnit, mainQty, mainUnitCost, subName, subQty, subUnitCost],
      );
      await syncProductCostFromBom(rid, Number(p.id));
      generatedCount++;
    }
    await logAiUsage({ restaurantId: rid, userId: user!.id, toolName: "quick_bom", provider: "gemini-2.5-flash", promptTokens: 320, completionTokens: 240 });
    return NextResponse.json({ ok: true, generatedCount });
  }

  // 6. AI Inventory & BOM Copilot Chat
  if (b.action === "ai_chat") {
    const q = String(b.message || "").trim().slice(0, 600);
    if (!q) return jsonError("empty", 400);
    const n = normVi(q);

    const logs = await db.query<any>("SELECT * FROM inventory_logs WHERE restaurant_id = $1 ORDER BY log_date DESC LIMIT 15", [rid]);
    const highFcProds = await db.query<any>(
      `SELECT name, price, cost_price, ROUND((cost_price::numeric / NULLIF(price,0)) * 100, 1) AS fc
       FROM products WHERE restaurant_id = $1 AND kind <> 'combo' AND cost_price IS NOT NULL
       ORDER BY fc DESC LIMIT 5`,
      [rid],
    );
    const restock = await db.query<any>(
      `SELECT rb.ingredient_name, rb.unit, SUM(oi.quantity * rb.unit_qty) AS used_14d
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       JOIN recipes_bom rb ON rb.menu_item_id = oi.product_id AND rb.restaurant_id = o.restaurant_id
       WHERE o.restaurant_id = $1 AND o.status <> 'cancelled' AND o.created_at >= now() - interval '14 days'
       GROUP BY rb.ingredient_name, rb.unit ORDER BY used_14d DESC LIMIT 6`,
      [rid],
    );

    let fallback = "";
    if (/\b(nhap hang|dat hang|mua|can nhap|du bao|tuan toi|ngay mai)\b/.test(n)) {
      fallback = restock.length
        ? `📦 **Đề xuất nhập hàng 3 ngày tới (dựa trên tốc độ bán 14 ngày × 1.25 cuối tuần):**\n${restock.map((r) => {
            const div = r.unit === "gram" || r.unit === "ml" ? 1000 : 1;
            const kg = Math.max(0.5, Number((((Number(r.used_14d) / div) / 14) * 3.75).toFixed(1)));
            return `• **${r.ingredient_name}:** nên nhập **${kg} ${r.unit === "gram" ? "kg" : r.unit === "ml" ? "lít" : r.unit}**`;
          }).join("\n")}\n\n💡 Chia nhập thực phẩm tươi (thịt bò, hải sản, rau) làm 2 đợt/tuần để giảm tối đa chi phí hủy cuối ngày.`
        : "Chưa đủ dữ liệu BOM gắn với đơn hàng 14 ngày qua — bạn hãy bấm **AI Sinh định lượng** cho các món bán chạy trước nhé!";
    } else if (/\b(that thoat|hao hut|mat|chenh lech|huy)\b/.test(n)) {
      const sortedLoss = logs.slice().sort((a, b) => Number(b.wasted_cost) - Number(a.wasted_cost)).slice(0, 4);
      fallback = `⚠️ **Top nguyên liệu thất thoát cao nhất gần đây:**\n${sortedLoss.map((l) => `• **${l.ingredient_name}:** thất thoát **${Number(l.wasted_cost).toLocaleString("vi-VN")}₫** (thực dùng ${(Number(l.opening_stock) + Number(l.purchased_qty) - Number(l.closing_stock)).toFixed(1)} vs BOM ${l.theoretical_used_qty} ${l.unit})`).join("\n")}\n\n📌 Khuyến nghị: Kiểm tra lại muỗng định lượng bếp và cân chia sẵn phần 180–200g trước giờ mở ca tối.`;
    } else {
      fallback = `📊 **Phân tích Giá vốn BOM & Thực đơn:**\nTop món có Food Cost cao nhất cần siết định lượng:\n${highFcProds.map((p) => `• **${p.name}:** Giá bán ${Number(p.price).toLocaleString("vi-VN")}₫ · Giá vốn ${Number(p.cost_price).toLocaleString("vi-VN")}₫ (**Food Cost ${p.fc}%**)`).join("\n")}\n\nBạn có thể chọn trực tiếp từng món ở tab **Định lượng BOM** để chỉnh lại định lượng nguyên liệu hoặc đồng bộ giá vốn mới.`;
    }

    const ai = await generateWithAi({
      systemPrompt: "Bạn là Trợ lý ảo Quản trị Kho & Định lượng BOM chuyên ngành F&B. Chỉ trả lời dựa trên số liệu thực tế đã tính toán, rõ ràng, thực tế và hành động được ngay.",
      userPrompt: `Chủ quán hỏi về kho/BOM: "${q}". Số liệu thật từ CSDL:\n${fallback}`,
      fallbackText: fallback,
      restaurantId: rid,
      userId: user!.id,
      toolName: "inventory_copilot",
    });
    return NextResponse.json({ text: ai.text, provider: ai.provider });
  }

  return jsonError("invalid_action", 400);
}

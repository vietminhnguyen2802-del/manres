"""AI Business Analyst (/api/admin/ba/*): access control, no cost leaks, demo/real split, proposals, numbers vs raw SQL, chat."""
import datetime as dt
import json
import os
import pathlib
import sqlite3
import subprocess

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[2]
TZ = dt.timezone(dt.timedelta(hours=7))
FORBIDDEN = ("cost_price", "unit_cost", "cost_is_demo", "costIsDemo", "unitCost", "grossProfit", "cogs", "marginPct", "unitProfit")


# ---------- raw SQL (SQLite file or PostgreSQL via psql) ----------

def sql(q):
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        out = subprocess.run(["psql", url, "-At", "-F", "\t", "-P", "null=\\N", "-c", q], capture_output=True, text=True, check=True).stdout
        return [[None if v == "\\N" else v for v in line.split("\t")] for line in out.splitlines() if line]
    con = sqlite3.connect(ROOT / ".data" / "test.db")
    try:
        return [list(r) for r in con.execute(q).fetchall()]
    finally:
        con.close()


def as_int(v):
    return None if v is None else int(v)


def as_bool(v):
    return v in (1, "1", "t", "true", True)


def parse_ts(v):
    v = str(v).replace(" ", "T")
    if v.endswith("Z"):
        v = v[:-1] + "+00:00"
    if v.endswith("+00"):
        v += ":00"
    return dt.datetime.fromisoformat(v)


def half_up(num, den):
    return (2 * num + den) // (2 * den)


def pct1(num, den):
    return half_up(num * 1000, den) / 10


def vnd(v):
    s = f"{abs(v):,}".replace(",", ".") + "đ"
    return "-" + s if v < 0 else s


def recompute(frm, to, mode):
    """Independent overview KPIs from raw rows (docs/AI_BUSINESS_ANALYST.md §3)."""
    start = dt.datetime.fromisoformat(frm).replace(tzinfo=TZ)
    end = dt.datetime.fromisoformat(to).replace(tzinfo=TZ) + dt.timedelta(days=1)
    cost = {}
    kinds = {}
    for pid, c, kind in sql("SELECT id, cost_price, kind FROM products"):
        cost[int(pid)] = as_int(c)
        kinds[int(pid)] = kind
    parts = {}
    for combo, pid, q in sql("SELECT combo_id, product_id, quantity FROM combo_items"):
        parts.setdefault(int(combo), []).append((int(pid), int(q)))

    def eff(pid):
        if cost.get(pid) is not None:
            return cost[pid]
        if kinds.get(pid) == "combo" and parts.get(pid):
            vals = [eff(p) for p, _ in parts[pid]]
            if all(v is not None for v in vals):
                return sum(v * q for v, (_, q) in zip(vals, parts[pid]))
        return None

    orders = {}
    for oid, created, sub, disc, sc, demo, status in sql("SELECT id, created_at, subtotal, discount, service_charge, is_demo, status FROM orders"):
        if status == "cancelled" or not (start <= parse_ts(created) < end):
            continue
        if mode != "all" and as_bool(demo) != (mode == "demo"):
            continue
        orders[oid] = int(sub) - int(disc) + int(sc)
    item_rev = covered = cogs = 0
    for oid, pid, q, price, uc in sql("SELECT order_id, product_id, quantity, unit_price, unit_cost FROM order_items"):
        if oid not in orders:
            continue
        lr = int(q) * int(price)
        item_rev += lr
        unit = as_int(uc)
        if unit is None and pid is not None:
            unit = eff(int(pid))
        if unit is not None:
            covered += lr
            cogs += int(q) * unit
    revenue, n = sum(orders.values()), len(orders)
    k = {"revenue": revenue, "orders": n, "avgOrderValue": half_up(revenue, n) if n else 0,
         "cogsCoveragePct": pct1(covered, item_rev) if item_rev else 0.0}
    if covered == 0:
        k.update(cogs=None, grossProfit=None, grossMarginPct=None)
    else:
        gp = revenue - cogs
        k.update(cogs=cogs, grossProfit=gp, grossMarginPct=pct1(gp, revenue) if revenue > 0 else None)
    return k


# ---------- helpers ----------

def ba(c, method, path, body=None, **params):
    return c.req(method, "/api/admin/ba/" + path, json=body, params=params or None)


def leaks(obj):
    text = json.dumps(obj, ensure_ascii=False)
    return [k for k in FORBIDDEN if f'"{k}"' in text]


ENDPOINTS = [
    ("GET", "overview", None), ("GET", "kpis", None), ("POST", "kpis/run-tests", {}), ("GET", "optimize", None),
    ("POST", "optimize/combo", {"budget": 500000, "people": 2, "mode": "both"}), ("POST", "simulate", {"productId": 1, "pricePct": -5}),
    ("POST", "proposals/BAP-NOPE/apply", {"confirm": True}), ("POST", "proposals/BAP-NOPE/reject", {}), ("GET", "proposals", None),
    ("POST", "chat", {"message": "hôm nay lời bao nhiêu"}), ("POST", "demo-data", {"action": "fill_demo_costs"}),
]


@pytest.fixture(scope="module")
def costs(admin):
    """Demo costs for the module; cleared (with demo orders) at the end."""
    r = ba(admin, "POST", "demo-data", {"action": "fill_demo_costs"})
    assert r.status_code == 200, r.text
    yield
    ba(admin, "POST", "demo-data", {"action": "clear"})


# ---------- tests ----------

def test_access_control_every_endpoint(mk, staff):
    anon = mk()
    for m, path, body in ENDPOINTS:
        assert ba(anon, m, path, body).status_code == 401, path
        assert ba(staff, m, path, body).status_code == 403, path


def test_fresh_real_data_is_empty_and_honest(admin):
    # Seed orders are demo data: a past real-only window has no data and no invented numbers.
    j = ba(admin, "GET", "overview", range="custom", **{"from": "2020-01-01", "to": "2020-01-31"}).json()
    assert j["hasData"] is False and j["dataMode"] == "real"
    assert j["kpi"]["revenue"] == 0 and j["kpi"]["orders"] == 0 and j["kpi"]["avgOrderValue"] == 0
    assert j["kpi"]["cogs"] is None and j["kpi"]["grossProfit"] is None and j["kpi"]["grossMarginPct"] is None
    assert j["bestCombo"] is None and len(j["daily"]) == 31
    assert {m["field"] for m in j["missing"]} >= {"inventory"}
    real = sql("SELECT count(*) FROM orders WHERE session_id LIKE 'seed-%' AND is_demo=" + ("true" if os.environ.get("TEST_DATABASE_URL") else "1"))
    total = sql("SELECT count(*) FROM orders WHERE session_id LIKE 'seed-%'")
    assert int(real[0][0]) == int(total[0][0]) > 0  # every seed order is flagged demo
    demo = ba(admin, "GET", "overview", range="30d", data="demo").json()
    assert demo["hasData"] is True and demo["usesDemo"] is True


def test_seed_does_not_invent_costs(admin):
    # Before any demo fill, products have no cost prices (fixture order: this runs before `costs`).
    if any(r[0] is not None for r in sql("SELECT cost_price FROM products WHERE cost_is_demo=" + ("true" if os.environ.get("TEST_DATABASE_URL") else "1"))):
        pytest.skip("demo costs already filled")
    j = ba(admin, "GET", "overview").json()
    assert j["missing"][0]["field"] == "cost_price"


def test_validation_errors(admin):
    for params in ({"range": "week"}, {"range": "custom"}, {"range": "custom", "from": "2026-11-05", "to": "2026-11-01"},
                   {"range": "custom", "from": "2025-01-01", "to": "2026-01-03"}, {"range": "custom", "from": "2026-02-30", "to": "2026-03-01"},
                   {"data": "fake"}):
        for path in ("overview", "kpis", "optimize"):
            r = ba(admin, "GET", path, **params)
            assert r.status_code == 400 and "error" in r.json(), (path, params, r.text)
    assert ba(admin, "GET", "overview", range="custom", **{"from": "2025-01-01", "to": "2026-01-01"}).status_code == 200  # 366 days
    assert ba(admin, "POST", "chat", {"message": "x", "range": "week"}).status_code == 400
    assert ba(admin, "POST", "chat", {"message": ""}).status_code == 422
    assert ba(admin, "POST", "chat", {"message": "x" * 1001}).status_code == 422
    assert ba(admin, "POST", "chat", {"message": "x", "history": [{"role": "user", "content": "a"}] * 21}).status_code == 422
    assert ba(admin, "POST", "optimize/combo", {"budget": 500000, "people": 21}).status_code == 422
    assert ba(admin, "POST", "simulate", {"productId": 1}).status_code == 422
    assert ba(admin, "POST", "simulate", {"productId": 1, "newPrice": 1, "pricePct": 2}).status_code == 422
    assert ba(admin, "POST", "demo-data", {"action": "generate", "days": 91}).status_code == 422
    assert ba(admin, "POST", "demo-data", {"action": "fill_demo_costs", "ratio": 0.9}).status_code == 422
    assert ba(admin, "GET", "proposals", status="weird").status_code == 400


def test_review_cost_not_applicable_and_replaced_proposal_is_404(admin):
    first = ba(admin, "GET", "optimize").json()
    rc = [p for p in first["proposals"] if p["type"] == "review_cost"]
    if not rc:
        pytest.skip("costs already complete")
    r = ba(admin, "POST", f"proposals/{rc[0]['id']}/apply", {"confirm": True})
    assert r.status_code == 400
    ba(admin, "GET", "optimize")  # regenerates: the old pending one is replaced
    assert ba(admin, "POST", f"proposals/{rc[0]['id']}/apply", {"confirm": True}).status_code == 404
    assert ba(admin, "POST", f"proposals/{rc[0]['id']}/reject").status_code == 404


def test_admin_product_crud_accepts_costs(admin):
    p = {"category_id": 4, "name": "Món giá vốn", "price": 50000, "kind": "side", "cost_price": 20000}
    r = admin.post("/api/admin/products", p)
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert r.json()["cost_price"] == 20000 and r.json()["cost_is_demo"] is False
    assert admin.put(f"/api/admin/products/{pid}", {"cost_is_demo": True}).json()["cost_is_demo"] is True
    j = admin.put(f"/api/admin/products/{pid}", {"cost_price": 21000}).json()
    assert j["cost_price"] == 21000 and j["cost_is_demo"] is False  # typed by the admin = real
    assert admin.put(f"/api/admin/products/{pid}", {"cost_price": -1}).status_code == 422
    assert admin.put(f"/api/admin/products/{pid}", {"cost_price": None}).json()["cost_price"] is None
    assert any("cost_price" in x for x in admin.get("/api/admin/products").json()["products"])
    admin.delete(f"/api/admin/products/{pid}")


def test_all_endpoints_ok_for_admin(admin, costs):
    for m, path, body in ENDPOINTS:
        if "BAP-NOPE" in path:
            continue
        r = ba(admin, m, path, body)
        assert r.status_code == 200, (path, r.text)
    k = ba(admin, "GET", "kpis").json()
    assert [x["key"] for x in k["kpis"]] == ["pricing_accuracy", "budget_compliance", "selection_time", "gross_profit", "gross_margin", "avg_order_value"]
    assert all(x["unit"] in ("%", "VND", "s") for x in k["kpis"]) and "usesDemo" in k
    assert k["lastTestRun"]["pricing"]["tested"] > 0
    assert k["kpis"][0]["value"] == 100.0 and k["kpis"][1]["value"] == 100.0  # run-tests above
    o = ba(admin, "GET", "optimize").json()
    assert set(o["menu"]) == {"star", "plowhorse", "puzzle", "dog"} and "usesDemo" in o
    plans = ba(admin, "POST", "optimize/combo", {"budget": 500000, "people": 2, "mode": "both"}).json()
    assert plans["feasible"] and all(p["price"] <= 500000 and p["withinBudget"] for p in plans["plans"])


def test_no_cost_or_profit_in_customer_or_staff_responses(mk, admin, staff, costs, menu):
    g = mk(); g.scan("T03")
    combo = next(p for p in menu.values() if p["kind"] == "combo")
    dish = menu["Ba chỉ heo"]
    bodies = [g.get("/api/menu").json(), g.get(f"/api/products/{combo['id']}").json(), g.get(f"/api/products/{dish['id']}").json(),
              g.post("/api/quote", {"items": [{"productId": dish["id"], "quantity": 2}, {"productId": combo["id"], "quantity": 1}]}).json()]
    order = g.post("/api/orders", {"items": [{"productId": dish["id"], "quantity": 1}, {"productId": combo["id"], "quantity": 1}], "guests": 2})
    assert order.status_code == 201, order.text
    oid = order.json()["id"]
    bodies += [order.json(), g.get("/api/orders").json(), g.get(f"/api/orders/{oid}").json()]
    g.delete("/api/chat")
    for msg in ("gợi ý cho 2 người 500k", "có combo nào", "cho mình xem ba chỉ heo"):
        bodies.append(g.post("/api/chat", {"message": msg, "lang": "vi"}).json())
    bodies.append(g.get("/api/chat").json())
    bodies += [staff.get("/api/orders", params={"all": 1}).json(), staff.get(f"/api/orders/{oid}").json(), staff.get("/api/admin/tables").json(),
               staff.get("/api/staff/stats").json(), staff.get("/api/service-requests", params={"all": 1}).json()]
    for b in bodies:
        assert leaks(b) == [], b
    staff.patch(f"/api/orders/{oid}", {"status": "cancelled"})


def test_unit_cost_snapshot_and_selection_timing(mk, admin, costs, menu):
    dish = menu["Bò sốt Bulgogi"]
    demo_cost = admin.get(f"/api/admin/products").json()["products"]
    demo_cost = next(p["cost_price"] for p in demo_cost if p["id"] == dish["id"])
    g = mk(); g.scan("T07")
    g.post("/api/chat", {"message": "xin chào", "lang": "vi"})  # chatted with Mia before ordering
    r = g.post("/api/orders", {"items": [{"productId": dish["id"], "quantity": 1}], "guests": 1})
    assert r.status_code == 201
    oid = r.json()["id"]
    assert sql(f"SELECT unit_cost FROM order_items WHERE order_id='{oid}'")[0][0] is None  # demo cost never snapshotted on a real order
    admin.put(f"/api/admin/products/{dish['id']}", {"cost_price": 61000})
    r2 = g.post("/api/orders", {"items": [{"productId": dish["id"], "quantity": 2}], "guests": 1})
    oid2 = r2.json()["id"]
    assert as_int(sql(f"SELECT unit_cost FROM order_items WHERE order_id='{oid2}'")[0][0]) == 61000
    admin.put(f"/api/admin/products/{dish['id']}", {"cost_price": 99000})  # later edits do not rewrite history
    assert as_int(sql(f"SELECT unit_cost FROM order_items WHERE order_id='{oid2}'")[0][0]) == 61000
    rows = sql("SELECT t.ordered_at, t.seconds, t.used_mia, t.is_demo FROM selection_timings t JOIN orders o ON o.session_id=t.guest_session_id "
               f"WHERE o.id='{oid}'")
    assert len(rows) == 1 and rows[0][0] is not None and int(rows[0][1]) >= 0 and as_bool(rows[0][2]) and not as_bool(rows[0][3])
    admin.put(f"/api/admin/products/{dish['id']}", {"cost_price": demo_cost})
    admin.put(f"/api/admin/products/{dish['id']}", {"cost_is_demo": True})  # back to the demo cost


def test_demo_data_generate_and_real_excludes_demo(admin, costs):
    r = ba(admin, "POST", "demo-data", {"action": "generate", "days": 3, "ordersPerDay": 5}).json()
    assert r["ok"] and r["counts"]["orders"] == 15 and r["counts"]["timings"] == 15 and r["counts"]["items"] >= 30
    for mode in ("real", "demo", "all"):
        o = ba(admin, "GET", "overview", range="7d", data=mode).json()
        exp = recompute(o["range"]["from"], o["range"]["to"], mode)
        got = {k: o["kpi"][k] for k in exp}
        assert got == exp, (mode, got, exp)
    real, demo, both = (ba(admin, "GET", "overview", range="7d", data=m).json()["kpi"] for m in ("real", "demo", "all"))
    assert real["orders"] + demo["orders"] == both["orders"]
    assert real["revenue"] + demo["revenue"] == both["revenue"]
    assert demo["orders"] >= 14  # ≥ 15 generated, minus the occasional cancelled one


def test_simulate_matches_formula(admin, costs, menu):
    dish = menu["Ba chỉ heo"]
    o = ba(admin, "GET", "overview", data="all").json()
    item = next(i for i in o["items"] if i["productId"] == dish["id"])
    s = ba(admin, "POST", "simulate", {"productId": dish["id"], "pricePct": -5}, data="all").json()
    new = half_up(item["price"] * 95, 100)
    assert s["oldPrice"] == item["price"] and s["newPrice"] == new and s["qty"] == item["qty"]
    assert s["delta"]["revenue"] == item["qty"] * (new - item["price"]) == s["delta"]["grossProfit"]
    assert s["before"]["cogs"] == item["qty"] * item["unitCost"] == s["after"]["cogs"]
    assert any("sản lượng" in a for a in s["assumptions"])
    assert ba(admin, "POST", "simulate", {"productId": 999999, "pricePct": 1}).status_code == 404
    pid = admin.post("/api/admin/products", {"category_id": 4, "name": "Chưa có giá vốn", "price": 10000, "kind": "side"}).json()["id"]
    r = ba(admin, "POST", "simulate", {"productId": pid, "newPrice": 12000})
    assert r.status_code == 422 and r.json()["missing"][0]["productIds"] == [pid]
    admin.delete(f"/api/admin/products/{pid}")


def test_proposal_apply_confirm_conflict_and_stale(admin, costs):
    props = ba(admin, "POST", "chat", {"message": "đề xuất 3 combo mới"}).json()["data"]["proposals"]
    assert len(props) == 3 and all(p["type"] == "new_combo" and p["status"] == "pending" for p in props)
    p1, p2, p3 = props
    for it in p1["change"]["items"]:
        assert it["productName"]
    assert ba(admin, "POST", f"proposals/{p1['id']}/apply", {}).status_code == 400
    assert ba(admin, "POST", f"proposals/{p1['id']}/apply", {"confirm": False}).status_code == 400
    r = ba(admin, "POST", f"proposals/{p1['id']}/apply", {"confirm": True})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["ok"] and j["proposal"]["status"] == "applied" and j["proposal"]["decidedBy"] is not None
    new_id = j["createdProductId"]
    created = admin.get(f"/api/products/{new_id}").json()
    assert created["is_available"] is False and created["price"] == p1["change"]["price"] and len(created["combo_items"]) == len(p1["change"]["items"])
    again = ba(admin, "POST", f"proposals/{p1['id']}/apply", {"confirm": True})
    assert again.status_code == 409 and again.json()["proposal"] == {"id": p1["id"], "status": "applied"}
    # Stale: a component's price changed after the proposal was made.
    comp = p2["change"]["items"][0]["productId"]
    old = admin.get(f"/api/products/{comp}").json()["price"]
    admin.put(f"/api/admin/products/{comp}", {"price": old + 1000})
    st = ba(admin, "POST", f"proposals/{p2['id']}/apply", {"confirm": True})
    assert st.status_code == 409 and st.json()["error"] == "stale" and st.json()["proposal"]["status"] == "stale"
    admin.put(f"/api/admin/products/{comp}", {"price": old})
    assert ba(admin, "POST", f"proposals/{p2['id']}/apply", {"confirm": True}).status_code == 409  # stays stale
    assert any(p["id"] == p2["id"] for p in ba(admin, "GET", "proposals", status="stale").json()["proposals"])
    assert ba(admin, "POST", f"proposals/{p3['id']}/reject").json() == {"ok": True}
    assert ba(admin, "POST", f"proposals/{p3['id']}/reject").status_code == 409
    assert ba(admin, "POST", f"proposals/{p3['id']}/apply", {"confirm": True}).json()["proposal"]["status"] == "rejected"
    admin.delete(f"/api/admin/products/{new_id}")


def test_reprice_apply_changes_price_then_restore(admin, costs):
    ba(admin, "POST", "demo-data", {"action": "generate", "days": 7, "ordersPerDay": 20})
    props = ba(admin, "GET", "optimize", data="all").json()["proposals"]
    rep = [p for p in props if p["type"] == "combo_reprice"]
    if not rep:
        pytest.skip("random demo data produced no low-margin, high-revenue combo")
    p = rep[0]
    assert p["change"]["productName"] and p["change"]["oldPrice"] < p["change"]["newPrice"]
    assert p["expected"]["assumptions"] and p["customerImpact"] in ("low", "medium", "high")
    r = ba(admin, "POST", f"proposals/{p['id']}/apply", {"confirm": True})
    assert r.status_code == 200, r.text
    assert admin.get(f"/api/products/{p['change']['productId']}").json()["price"] == p["change"]["newPrice"]
    admin.put(f"/api/admin/products/{p['change']['productId']}", {"price": p["change"]["oldPrice"]})


def test_chat_demo_answers_sample_questions_with_endpoint_numbers(admin, costs):
    ba(admin, "POST", "demo-data", {"action": "generate", "days": 2, "ordersPerDay": 10})

    def ask(q):
        r = ba(admin, "POST", "chat", {"message": q, "data": "all"})
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["provider"] == "demo" and set(j["data"]) >= {"tables", "proposals", "plans"}
        return j

    j = ask("hôm nay lời bao nhiêu")
    k = ba(admin, "GET", "overview", range="today", data="all").json()["kpi"]
    assert j["toolCalls"][0]["name"] == "get_overview"
    assert vnd(k["revenue"]) in j["text"] and vnd(k["grossProfit"]) in j["text"]

    o = ba(admin, "GET", "overview", data="all").json()
    j = ask("món nào lợi nhuận cao nhất")
    top = max((i for i in o["items"] if i["grossProfit"] is not None), key=lambda i: i["grossProfit"])
    assert top["name"] in j["text"] and vnd(top["grossProfit"]) in j["text"]

    j = ask("combo nào biên thấp nhất")
    low = min((c for c in o["combos"] if c["marginPct"] is not None), key=lambda c: c["marginPct"])
    assert low["name"] in j["text"]

    j = ask("giảm giá combo A 5% thì sao")
    call = next(t for t in j["toolCalls"] if t["name"] == "simulate_price_change")
    s = ba(admin, "POST", "simulate", {"productId": call["args"]["productId"], "pricePct": -5}, data="all").json()
    assert vnd(s["delta"]["grossProfit"]) in j["text"] and vnd(s["newPrice"]) in j["text"]

    j = ask("ngân sách 500.000 nên đề xuất combo nào")
    assert j["toolCalls"][0]["args"] == {"budget": 500000, "people": 2, "mode": "both"}
    plans = ba(admin, "POST", "optimize/combo", {"budget": 500000, "people": 2, "mode": "both"}).json()["plans"]
    assert vnd(plans[0]["grossProfit"]) in j["text"] and j["data"]["plans"][0]["price"] == plans[0]["price"] <= 500000

    j = ask("điều chỉnh thực đơn tuần tới")
    assert j["data"]["proposals"] and all(p["status"] == "pending" for p in j["data"]["proposals"])
    pending = {p["id"] for p in ba(admin, "GET", "proposals", status="pending").json()["proposals"]}
    assert {p["id"] for p in j["data"]["proposals"]} <= pending

    j = ask("đề xuất 3 combo mới")
    assert len(j["data"]["proposals"]) == 3 and all(p["type"] == "new_combo" for p in j["data"]["proposals"])

    before = sql("SELECT count(*) FROM ba_proposals WHERE status='applied'")
    j = ask("áp dụng đi")
    assert "Áp dụng" in j["text"] and sql("SELECT count(*) FROM ba_proposals WHERE status='applied'") == before  # chat never applies

    j = ask("thời tiết thế nào")
    assert j["toolCalls"] == [] and "chưa hiểu" in j["text"]


def test_demo_clear_removes_demo_only(admin, costs):
    ba(admin, "POST", "demo-data", {"action": "generate", "days": 1, "ordersPerDay": 2})
    real_before = ba(admin, "GET", "overview", range="30d", data="real").json()["kpi"]["orders"]
    r = ba(admin, "POST", "demo-data", {"action": "clear"}).json()
    assert r["ok"] and r["counts"]["orders"] >= 2 and r["counts"]["costs"] > 0
    assert ba(admin, "GET", "overview", range="30d", data="demo").json()["hasData"] is False
    assert ba(admin, "GET", "overview", range="30d", data="real").json()["kpi"]["orders"] == real_before
    assert all(r[0] is None for r in sql("SELECT cost_price FROM products WHERE cost_is_demo=" + ("true" if os.environ.get("TEST_DATABASE_URL") else "1")))
    ba(admin, "POST", "demo-data", {"action": "fill_demo_costs"})  # the module fixture clears again at the end

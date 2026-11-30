import jwt_helper  # noqa: F401  (forged-cookie helper)


def order(c, menu, **kw):
    body = {"items": [{"productId": menu["Ba chỉ heo"]["id"], "quantity": 2, "note": "chín vừa"}], "guests": 3, **kw}
    return c.post("/api/orders", body)


def test_place_order_and_status(guest, menu):
    r = order(guest, menu)
    assert r.status_code == 201, r.text
    j = r.json()
    assert j["id"].startswith("ORD-") and j["status"] == "pending"
    assert j["totals"]["subtotal"] == 198000
    o = guest.get(f"/api/orders/{j['id']}").json()
    assert o["table_number"] == "T05" and o["items"][0]["note"] == "chín vừa" and o["items"][0]["unit_price"] == 99000
    assert j["id"] in [x["id"] for x in guest.get("/api/orders").json()["orders"]]


def test_order_requires_session_and_valid_input(mk, menu):
    anon = mk()
    assert order(anon, menu).status_code == 401
    c = mk(); c.scan("T02")
    assert c.post("/api/orders", {"items": [], "guests": 2}).status_code == 422
    assert c.post("/api/orders", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": 1}], "guests": 0}).status_code == 422


def test_price_manipulation_ignored(guest, menu):
    r = guest.post("/api/orders", {"items": [{"productId": menu["Sườn bò"]["id"], "quantity": 1, "unitPrice": 1, "unit_price": 1}], "guests": 2, "total": 1, "subtotal": 1})
    assert r.status_code == 201
    assert r.json()["totals"]["subtotal"] == 189000


def test_table_cannot_be_changed_via_body_or_query(mk, menu):
    c = mk(); c.scan("T03")
    r = c.post("/api/orders?table=T09", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": 1}], "guests": 1, "table": "T09", "table_id": 9, "tableId": 9})
    assert r.status_code == 201
    assert c.get(f"/api/orders/{r.json()['id']}").json()["table_number"] == "T03"


def test_forged_and_tampered_table_cookie_rejected(mk, menu):
    c = mk(); c.scan("T04")
    good = c.s.cookies.get("tsess")
    head, payload, sig = good.split(".")
    for bad in [f"{head}.{payload}.{sig[:-3]}abc", jwt_helper.forge(9), "garbage"]:
        x = mk(); x.s.cookies.set("tsess", bad)
        assert order(x, menu).status_code == 401
        assert x.get("/api/session").json()["table"] is None


def test_unknown_table_and_bad_format(mk):
    c = mk()
    assert c.post("/api/session", {"table": "T99"}).status_code == 404
    assert c.post("/api/session", {"table": "../etc"}).status_code == 422


def test_cannot_read_other_customers_order(mk, menu):
    a, b = mk(), mk()
    a.scan("T06"); b.scan("T06")  # same table, different guest sessions
    oid = order(a, menu).json()["id"]
    assert b.get(f"/api/orders/{oid}").status_code == 404
    assert oid not in [x["id"] for x in b.get("/api/orders").json()["orders"]]
    assert b.patch(f"/api/orders/{oid}", {"status": "cancelled"}).status_code == 404
    anon = mk()
    assert anon.get(f"/api/orders/{oid}").status_code == 404


def test_customer_cannot_advance_status_staff_can(guest, staff, menu):
    oid = order(guest, menu).json()["id"]
    assert guest.patch(f"/api/orders/{oid}", {"status": "completed"}).status_code == 403
    for s in ["confirmed", "preparing", "serving", "completed"]:
        assert staff.patch(f"/api/orders/{oid}", {"status": s}).status_code == 200
    assert staff.patch(f"/api/orders/{oid}", {"status": "pending"}).status_code == 409
    assert guest.get(f"/api/orders/{oid}").json()["status"] == "completed"


def test_customer_can_cancel_only_pending(guest, staff, menu):
    a = order(guest, menu).json()["id"]
    assert guest.patch(f"/api/orders/{a}", {"status": "cancelled"}).status_code == 200
    b = order(guest, menu).json()["id"]
    staff.patch(f"/api/orders/{b}", {"status": "confirmed"})
    assert guest.patch(f"/api/orders/{b}", {"status": "cancelled"}).status_code == 403


def test_staff_sees_new_order(guest, staff, menu):
    oid = order(guest, menu).json()["id"]
    ids = [o["id"] for o in staff.get("/api/orders", params={"all": 1}).json()["orders"]]
    assert oid in ids
    assert guest.get("/api/orders", params={"all": 1}).json()["orders"] != staff.get("/api/orders", params={"all": 1}).json()["orders"]


def test_takeaway_needs_contact(mk, menu):
    c = mk(); c.post("/api/session", {})
    items = [{"productId": menu["Trà đào"]["id"], "quantity": 1}]
    assert c.post("/api/orders", {"items": items, "guests": 1, "orderType": "takeaway"}).status_code == 422
    r = c.post("/api/orders", {"items": items, "guests": 1, "orderType": "takeaway", "name": "An", "phone": "0900000000"})
    assert r.status_code == 201
    assert c.post("/api/orders", {"items": items, "guests": 1, "orderType": "dine_in"}).status_code == 400


def test_roles(mk, admin, staff):
    anon = mk()
    assert anon.get("/api/admin/products").status_code == 401
    assert anon.get("/api/staff/stats").status_code == 401
    assert staff.get("/api/admin/products").status_code == 403
    assert staff.get("/api/admin/analytics").status_code == 403
    assert staff.get("/api/staff/stats").status_code == 200
    cust = mk(); cust.login("customer@demo.local", "customer123")
    assert cust.get("/api/staff/stats").status_code == 403
    assert cust.get("/api/admin/tables").status_code == 403
    assert cust.get("/api/service-requests", params={"all": 1}).json()["requests"] == []
    assert admin.get("/api/admin/products").status_code == 200


def test_login_and_register_cannot_escalate(mk):
    c = mk()
    assert c.post("/api/auth/login", {"email": "admin@demo.local", "password": "wrong"}).status_code == 401
    r = c.post("/api/auth/register", {"name": "X", "email": "x1@test.local", "password": "secret1", "role": "admin"})
    assert r.status_code in (201, 409)
    if r.status_code == 201:
        assert r.json()["user"]["role"] == "customer"
    assert c.get("/api/admin/products").status_code == 403
    forged = mk(); forged.s.cookies.set("auth", "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYWRtaW4ifQ.xxx")
    assert forged.get("/api/admin/products").status_code == 401

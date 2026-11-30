import io


def test_product_crud_and_validation(admin, guest):
    p = {"category_id": 4, "name": "Món thử nghiệm", "name_en": "Test dish", "price": 77000, "description": "x", "ingredients": "y", "kind": "side"}
    r = admin.post("/api/admin/products", p)
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert r.json()["image_url"].startswith("/api/img/")
    assert any(x["id"] == pid for x in guest.get("/api/menu", params={"q": "thử nghiệm"}).json()["products"])
    assert admin.put(f"/api/admin/products/{pid}", {"price": 88000, "is_best_seller": True}).json()["price"] == 88000
    assert admin.put(f"/api/admin/products/{pid}", {"price": -5}).status_code == 422
    assert admin.post("/api/admin/products", {**p, "price": -1}).status_code == 422
    assert admin.post("/api/admin/products", {**p, "spicy_level": 9}).status_code == 422
    assert admin.post("/api/admin/products", {**p, "category_id": 9999}).status_code == 409
    assert admin.delete(f"/api/admin/products/{pid}").status_code == 200
    assert admin.delete(f"/api/admin/products/{pid}").status_code == 404


def test_placeholder_image_served(guest):
    r = guest.get("/api/img/lau-bo")
    assert r.status_code == 200 and r.headers["content-type"].startswith("image/svg")


def test_upload_rules(admin, guest):
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 100
    r = admin.post("/api/admin/upload", files={"file": ("a.png", io.BytesIO(png), "image/png")})
    assert r.status_code == 201
    url = r.json()["url"]
    assert guest.get(url).status_code == 200
    assert admin.post("/api/admin/upload", files={"file": ("a.html", io.BytesIO(b"<script>"), "text/html")}).status_code == 415
    assert guest.post("/api/admin/upload", files={"file": ("a.png", io.BytesIO(png), "image/png")}).status_code == 401
    assert guest.get("/api/uploads/..%2f..%2fpackage.json").status_code == 404


def test_table_management_and_qr(admin, guest):
    r = admin.post("/api/admin/tables", {"table_number": "VIP1", "capacity": 12})
    assert r.status_code == 201
    tid = r.json()["id"]
    assert admin.post("/api/admin/tables", {"table_number": "VIP1", "capacity": 2}).status_code == 409
    assert admin.post("/api/admin/tables", {"table_number": "bad num!", "capacity": 2}).status_code == 422
    qr = admin.get(f"/api/admin/tables/{tid}/qr").json()
    assert "table=VIP1" in qr["url"] and qr["dataUrl"].startswith("data:image/png")
    # scanning the QR URL's key works; wrong key is rejected
    key = qr["url"].split("k=")[1]
    assert guest.post("/api/session", {"table": "VIP1", "k": key}).status_code == 200
    assert guest.post("/api/session", {"table": "VIP1", "k": "wrong"}).status_code == 403
    guest.scan("T05")
    assert admin.put(f"/api/admin/tables/{tid}", {"table_number": "VIP2", "capacity": 10}).json()["table_number"] == "VIP2"
    tables = admin.get("/api/admin/tables").json()["tables"]
    assert any(t["table_number"] == "VIP2" and t["occupied"] is False for t in tables)
    assert admin.delete(f"/api/admin/tables/{tid}").status_code == 200


def test_disabled_table_cannot_be_used(admin, mk):
    tid = admin.post("/api/admin/tables", {"table_number": "OFF1", "capacity": 2}).json()["id"]
    admin.put(f"/api/admin/tables/{tid}", {"table_number": "OFF1", "capacity": 2, "status": "disabled"})
    assert mk().post("/api/session", {"table": "OFF1"}).status_code == 404
    admin.delete(f"/api/admin/tables/{tid}")


def test_promotions_and_voucher_effect(admin, guest, menu):
    bad = {"name": "bad", "discount_type": "percent", "discount_value": 150, "start_date": "2026-01-01", "end_date": "2026-12-31"}
    assert admin.post("/api/admin/promotions", bad).status_code == 422
    assert admin.post("/api/admin/promotions", {**bad, "discount_value": 10, "end_date": "2025-01-01"}).status_code == 422
    ok = {"name": "T20", "code": "TEST20", "discount_type": "percent", "discount_value": 20, "min_order": 100000, "start_date": "2026-01-01", "end_date": "2030-12-31"}
    r = admin.post("/api/admin/promotions", ok)
    assert r.status_code == 201
    pid = r.json()["id"]
    assert admin.post("/api/admin/promotions", ok).status_code == 409
    q = guest.post("/api/quote", {"items": [{"productId": menu["Ba chỉ heo"]["id"], "quantity": 2}], "voucher": "test20"}).json()
    assert q["totals"]["discount"] == 39600
    admin.put(f"/api/admin/promotions/{pid}", {"is_active": False})
    assert guest.post("/api/quote", {"items": [{"productId": menu["Ba chỉ heo"]["id"], "quantity": 2}], "voucher": "TEST20"}).json()["voucherError"] == "voucher_invalid"
    assert admin.delete(f"/api/admin/promotions/{pid}").status_code == 200


def test_categories(admin):
    r = admin.post("/api/admin/categories", {"name": "Món thử", "group_key": "side"})
    assert r.status_code == 201
    cid = r.json()["id"]
    assert admin.delete("/api/admin/categories/4").status_code == 409  # has products
    assert admin.delete(f"/api/admin/categories/{cid}").status_code == 200


def test_analytics_shape(admin):
    j = admin.get("/api/admin/analytics", params={"days": 30}).json()
    assert j["kpi"]["orders"] > 0 and j["kpi"]["revenue"] > 0 and j["best"] and j["byCat"] and j["hours"] and "grill" in j
    assert admin.get("/api/admin/analytics", params={"days": "1; DROP TABLE orders"}).status_code == 200


def test_partial_update_does_not_wipe_other_fields(admin, menu):
    p = menu["Bạch tuộc nướng"]
    admin.put(f"/api/admin/products/{p['id']}", {"is_available": False})
    try:
        row = next(x for x in admin.get("/api/admin/products").json()["products"] if x["id"] == p["id"])
        assert row["is_available"] is False
        for k in ("name_en", "image_url", "ingredients", "description", "price", "spicy_level", "protein", "kind"):
            assert row[k] == p[k], k
    finally:
        admin.put(f"/api/admin/products/{p['id']}", {"is_available": True})

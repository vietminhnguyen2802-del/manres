def test_menu_has_seed_data(guest):
    j = guest.get("/api/menu").json()
    assert len(j["products"]) >= 30
    assert sum(1 for p in j["products"] if p["kind"] == "combo") == 5
    assert all(p["image_url"] for p in j["products"])


def test_search_and_filters(guest):
    names = [p["name"] for p in guest.get("/api/menu", params={"q": "kim chi"}).json()["products"]]
    assert "Lẩu kim chi" in names and all("kim" in n.lower() for n in names)
    veg = guest.get("/api/menu", params={"veg": 1}).json()["products"]
    assert veg and all(p["is_vegetarian"] for p in veg)
    ns = guest.get("/api/menu", params={"spicy": 0}).json()["products"]
    assert all(p["spicy_level"] == 0 for p in ns)
    pr = guest.get("/api/menu", params={"min": 100000, "max": 130000}).json()["products"]
    assert pr and all(100000 <= p["price"] <= 130000 for p in pr)
    best = guest.get("/api/menu", params={"best": 1}).json()["products"]
    assert best and all(p["is_best_seller"] for p in best)


def test_seed_prices_match_spec(menu):
    for n, price in {"Ba chỉ bò Mỹ": 129000, "Bò sốt Bulgogi": 149000, "Ba chỉ heo": 99000, "Sườn bò": 189000, "Tôm nướng": 119000,
                     "Mực nướng": 109000, "Lẩu kim chi": 159000, "Lẩu nấm": 149000, "Rau nấm tổng hợp": 49000, "Cơm chiên kim chi": 59000,
                     "Trà đào": 35000, "Coca-Cola": 20000}.items():
        assert menu[n]["price"] == price


def test_quote_computes_totals_on_backend(guest, menu):
    a, b = menu["Ba chỉ bò Mỹ"], menu["Trà đào"]
    j = guest.post("/api/quote", {"items": [{"productId": a["id"], "quantity": 2}, {"productId": b["id"], "quantity": 3}]}).json()
    sub = 2 * 129000 + 3 * 35000
    t = j["totals"]
    assert t["subtotal"] == sub and t["discount"] == 0
    assert t["serviceCharge"] == round(sub * 0.05)
    assert t["tax"] == round((sub + t["serviceCharge"]) * 0.08)
    assert t["total"] == sub + t["serviceCharge"] + t["tax"]


def test_quote_ignores_client_prices(guest, menu):
    a = menu["Sườn bò"]
    j = guest.post("/api/quote", {"items": [{"productId": a["id"], "quantity": 1, "unitPrice": 1, "price": 1}]}).json()
    assert j["totals"]["subtotal"] == 189000


def test_quote_validation(guest, menu):
    assert guest.post("/api/quote", {"items": []}).status_code == 422
    assert guest.post("/api/quote", {"items": [{"productId": 999999, "quantity": 1}]}).status_code == 409
    assert guest.post("/api/quote", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": 0}]}).status_code == 422
    assert guest.post("/api/quote", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": 100}]}).status_code == 422
    assert guest.post("/api/quote", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": -3}]}).status_code == 422


def test_vouchers(guest, menu):
    items = [{"productId": menu["Sườn bò"]["id"], "quantity": 2}]
    j = guest.post("/api/quote", {"items": items, "voucher": "WELCOME50"}).json()
    assert j["totals"]["discount"] == 50000 and j["voucher"] == "WELCOME50"
    assert guest.post("/api/quote", {"items": items, "voucher": "NOPE"}).json()["voucherError"] == "voucher_invalid"
    small = guest.post("/api/quote", {"items": [{"productId": menu["Coca-Cola"]["id"], "quantity": 1}], "voucher": "WELCOME50"}).json()
    assert small["voucherError"] == "voucher_min_order"
    auto = guest.post("/api/quote", {"items": [{"productId": menu["Sườn bò"]["id"], "quantity": 3}]}).json()
    assert auto["totals"]["discount"] == round(567000 * 0.10)


def test_unavailable_product_rejected(guest, admin, menu):
    p = menu["Mực nướng"]
    assert admin.put(f"/api/admin/products/{p['id']}", {"is_available": False}).status_code == 200
    try:
        assert guest.post("/api/quote", {"items": [{"productId": p["id"], "quantity": 1}]}).status_code == 409
        o = guest.post("/api/orders", {"items": [{"productId": p["id"], "quantity": 1}], "guests": 2})
        assert o.status_code == 409
    finally:
        admin.put(f"/api/admin/products/{p['id']}", {"is_available": True})


def test_every_product_image_loads(guest):
    for p in guest.get("/api/menu").json()["products"]:
        r = guest.get(p["image_url"])
        assert r.status_code == 200 and r.headers["content-type"].startswith("image/"), p["slug"]
        assert len(r.content) < 200_000, p["slug"]


def test_real_photos_used_for_all_products(guest):
    urls = {p["slug"]: p["image_url"] for p in guest.get("/api/menu").json()["products"]}
    svg = [s for s, u in urls.items() if u.startswith("/api/img/")]
    assert svg == [], svg  # every product now has a real photo (trung-hap added in the image refresh)

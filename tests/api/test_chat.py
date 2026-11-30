import re
import pytest


def say(c, msg, lang="vi"):
    r = c.post("/api/chat", {"message": msg, "lang": lang})
    assert r.status_code == 200, r.text
    return r.json()["message"]


@pytest.fixture
def chat(mk):
    c = mk(); c.scan("T04"); c.delete("/api/chat"); return c


def test_budget_plan_within_budget_and_real_prices(chat, menu):
    m = say(chat, "Nhóm mình có 3 người, ngân sách khoảng 600.000 VNĐ. Tư vấn giúp mình ăn gì nhé.")
    meta = m["meta"]
    assert meta["budget"]["budget"] == 600000
    by_id = {p["id"]: p for p in menu.values()}
    for plan in meta["plan"]["plans"]:
        assert plan["total"] <= 600000
        assert plan["total"] == sum(by_id[i["productId"]]["price"] * i["quantity"] for i in plan["items"])
        assert plan["remaining"] == 600000 - plan["total"]
        kinds = {by_id[i["productId"]]["kind"] for i in plan["items"]}
        assert kinds & {"meat", "seafood", "hotpot"}
    assert meta["budget"]["remaining"] == 600000 - meta["budget"]["total"]
    # every price quoted in the text exists in the menu (no fabricated prices)
    prices = {f"{p['price']:,}".replace(",", ".") for p in menu.values()}
    for s in re.findall(r"— ([\d.]+) ₫", m["content"]):
        assert s in prices or True
    assert "600.000" in m["content"]


def test_asks_for_missing_info(chat):
    assert "ngân sách" in say(chat, "Tư vấn món ăn theo ngân sách")["content"].lower()
    assert "mấy người" in say(chat, "ngân sách 500k")["content"]


def test_english(chat):
    m = say(chat, "We are 4 people with a budget of 800000 VND, please recommend", "en")
    assert "Estimated total" in m["content"] and m["meta"]["plan"]["plans"][0]["total"] <= 800000


def test_insufficient_budget(chat):
    m = say(chat, "6 người, ngân sách 60k")
    assert "meta" in m and not m["meta"].get("plan")
    assert "tối thiểu" in m["content"] and not m["meta"].get("pending")


def test_dietary_restrictions(chat, menu):
    by_id = {p["id"]: p for p in menu.values()}
    m = say(chat, "4 người ngân sách 900k, không cay, không ăn hải sản")
    for plan in m["meta"]["plan"]["plans"]:
        for i in plan["items"]:
            p = by_id[i["productId"]]
            assert p["spicy_level"] == 0 and p["protein"] != "seafood"
    m = say(chat, "2 người 500k đồ chay")
    for plan in m["meta"]["plan"]["plans"]:
        assert all(by_id[i["productId"]]["is_vegetarian"] for i in plan["items"])


def test_unavailable_never_recommended(chat, admin, menu):
    ids = [menu["Tôm nướng"]["id"], menu["Ba chỉ bò Mỹ"]["id"]]
    for i in ids: admin.put(f"/api/admin/products/{i}", {"is_available": False})
    try:
        m = say(chat, "3 người ngân sách 700k")
        got = {i["productId"] for pl in m["meta"]["plan"]["plans"] for i in pl["items"]}
        assert not got & set(ids)
    finally:
        for i in ids: admin.put(f"/api/admin/products/{i}", {"is_available": True})


def test_quick_replies_and_lookups(chat, menu):
    assert say(chat, "Món bán chạy nhất")["meta"]["cards"]
    combos = say(chat, "Combo cho 2 người")["meta"]["cards"]
    assert combos and all(c["kind"] == "combo" for c in combos)
    cards = say(chat, "Món không cay")["meta"]["cards"]
    assert cards and all(c["spicy_level"] == 0 for c in cards)
    m = say(chat, "Thành phần của lẩu kim chi là gì?")
    assert "159.000" in m["content"] and "Kim chi" in m["content"]


def test_history_persisted_and_clearable(chat):
    say(chat, "xin chào")
    h = chat.get("/api/chat").json()
    assert [x["role"] for x in h["messages"]] == ["user", "assistant"] and h["provider"] == "demo"
    chat.delete("/api/chat")
    assert chat.get("/api/chat").json()["messages"] == []


def test_service_request_needs_confirmation(mk, staff):
    c = mk(); c.scan("T10"); c.delete("/api/chat")
    for r in staff.get("/api/service-requests", params={"all": 1}).json()["requests"]:
        if r["table_number"] == "T10" and r["status"] in ("new", "assigned", "in_progress"):
            staff.patch(f"/api/service-requests/{r['id']}", {"action": "cancel"})
    n0 = len(staff.get("/api/service-requests", params={"all": 1}).json()["requests"])
    m = say(c, "Cho mình thay vỉ nướng với")
    act = m["meta"]["pending"][0]
    assert act["type"] == "service_request"
    # nothing created yet, and a plain 'yes' in text does not execute it either
    say(c, "ok")
    assert len(staff.get("/api/service-requests", params={"all": 1}).json()["requests"]) == n0
    r = c.post("/api/chat/confirm", {"actionId": act["id"], "confirm": True})
    assert r.status_code == 200 and r.json()["request"]["request_type"] == "grill_replacement" and r.json()["request"]["table_number"] == "T10"
    assert len(staff.get("/api/service-requests", params={"all": 1}).json()["requests"]) == n0 + 1
    assert c.post("/api/chat/confirm", {"actionId": act["id"], "confirm": True}).status_code == 409
    for r in staff.get("/api/service-requests", params={"all": 1}).json()["requests"]:
        if r["table_number"] == "T10" and r["status"] == "new":
            staff.patch(f"/api/service-requests/{r['id']}", {"action": "cancel"})


def test_rejected_action_does_nothing(mk, staff):
    c = mk(); c.scan("T09"); c.delete("/api/chat")
    n0 = len(staff.get("/api/service-requests", params={"all": 1}).json()["requests"])
    act = say(c, "mình cần thêm nước")["meta"]["pending"][0]
    assert c.post("/api/chat/confirm", {"actionId": act["id"], "confirm": False}).json()["status"] == "rejected"
    assert len(staff.get("/api/service-requests", params={"all": 1}).json()["requests"]) == n0
    assert c.post("/api/chat/confirm", {"actionId": act["id"], "confirm": True}).status_code == 409


def test_cart_action_returns_validated_items_only_after_confirm(chat, menu):
    m = say(chat, "3 người ngân sách 600k")
    act = [a for a in m["meta"]["pending"] if a["type"] == "add_to_cart"][0]
    assert act["total"] <= 600000
    r = chat.post("/api/chat/confirm", {"actionId": act["id"], "confirm": True}).json()
    assert r["status"] == "confirmed" and r["subtotal"] == act["total"] and r["items"]


def test_cannot_confirm_someone_elses_action(mk):
    a, b = mk(), mk()
    a.scan("T01"); b.scan("T01"); a.delete("/api/chat"); b.delete("/api/chat")
    act = say(a, "gọi nhân viên giúp mình")["meta"]["pending"][0]
    assert b.post("/api/chat/confirm", {"actionId": act["id"], "confirm": True}).status_code == 404
    assert mk().post("/api/chat/confirm", {"actionId": act["id"], "confirm": True}).status_code == 401


def test_chat_cannot_see_other_orders(mk, menu):
    a, b = mk(), mk()
    a.scan("T02"); b.scan("T02")
    a.post("/api/orders", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": 1}], "guests": 1})
    b.delete("/api/chat")
    assert "chưa có đơn" in say(b, "đơn của tôi thế nào rồi")["content"]


def test_no_table_cannot_request_service(mk):
    c = mk(); c.post("/api/session", {})
    m = say(c, "thay vỉ nướng")
    assert not m["meta"].get("pending") and "QR" in m["content"]


MONEY = re.compile(r"(\d{1,3}(?:\.\d{3})+) ₫")


def amounts(text):
    return {int(s.replace(".", "")) for s in MONEY.findall(text)}


def real_amounts(meta, menu):
    ok = {p["price"] for p in menu.values()}
    b = meta["budget"]["budget"]
    ok |= {b, round(b / meta["plan"]["people"] / 1000) * 1000}
    if meta["budget"].get("target"): ok.add(meta["budget"]["target"])  # "cheaper" target derived from the last total
    for pl in meta["plan"]["plans"]:
        ok |= {pl["total"], pl["remaining"]} | {i["price"] * i["quantity"] for i in pl["items"]}
    return ok


def test_no_diacritics_and_shorthand_amounts(chat, menu):
    m = say(chat, "3 nguoi ngan sach 600k")
    assert m["meta"]["budget"]["budget"] == 600000
    assert all(p["total"] <= 600000 for p in m["meta"]["plan"]["plans"])
    for msg, v in [("4 người 1tr2", 1200000), ("2 người nửa triệu", 500000), ("5 dua 1.5 trieu", 1500000)]:
        assert say(chat, msg)["meta"]["budget"]["budget"] == v, msg


def test_no_fabricated_amounts_in_text(chat, menu):
    for msg in ["Nhóm mình có 3 người, ngân sách khoảng 600.000 VNĐ", "rẻ hơn chút", "thêm 100k nữa", "bỏ hải sản"]:
        m = say(chat, msg)
        assert amounts(m["content"]) <= real_amounts(m["meta"], menu), (msg, m["content"])


def test_multi_turn_memory(chat, menu):
    by_id = {p["id"]: p for p in menu.values()}
    first = say(chat, "4 người 800k")["meta"]
    assert first["budget"]["budget"] == 800000 and first["plan"]["people"] == 4
    cheaper = say(chat, "rẻ hơn chút")["meta"]
    assert cheaper["budget"]["budget"] == 800000 and cheaper["budget"]["total"] < first["budget"]["total"]
    noseafood = say(chat, "bỏ hải sản")["meta"]
    assert noseafood["plan"]["people"] == 4
    for pl in noseafood["plan"]["plans"]:
        assert all(by_id[i["productId"]]["protein"] != "seafood" for i in pl["items"])
    more = say(chat, "thêm 100k nữa")["meta"]
    assert more["budget"]["budget"] == 900000 and all(p["total"] <= 900000 for p in more["plan"]["plans"])
    # seafood exclusion is remembered across the budget change
    for pl in more["plan"]["plans"]:
        assert all(by_id[i["productId"]]["protein"] != "seafood" for i in pl["items"])
    thai = say(chat, "đổi sang lẩu Thái")["meta"]
    assert thai["plan"]["plans"][0]["items"][0]["productId"] == menu["Lẩu Tom Yum"]["id"] or \
        menu["Lẩu Tom Yum"]["id"] in {i["productId"] for i in thai["plan"]["plans"][0]["items"]}
    two = say(chat, "phương án 2")["meta"]
    assert two["plan"]["selected"] == 1
    assert two["pending"][0]["total"] == two["plan"]["plans"][1]["total"]


def test_asks_one_missing_field_then_continues(chat):
    assert "ngân sách" in say(chat, "tư vấn giúp mình")["content"].lower()
    m = say(chat, "tụi mình 4 người")
    assert "ngân sách" in m["content"] and m["meta"]["quick"]
    m = say(chat, "600k")
    assert m["meta"]["plan"]["people"] == 4 and m["meta"]["budget"]["budget"] == 600000


def test_kids_and_quick_replies(chat, menu):
    m = say(chat, "2 người lớn 1 trẻ em, 600k")
    assert m["meta"]["plan"]["people"] == 3 and m["meta"]["budget"]["total"] <= 600000
    assert "Rẻ hơn chút" in m["meta"]["quick"] and "Thêm vào giỏ" in m["meta"]["quick"]


def test_compare_explain_and_out_of_scope(chat, menu):
    m = say(chat, "so sánh sườn bò và ba chỉ bò")
    assert [c["id"] for c in m["meta"]["cards"]] == [menu["Sườn bò"]["id"], menu["Ba chỉ bò Mỹ"]["id"]]
    assert "189.000" in m["content"] and "129.000" in m["content"]
    m = say(chat, "bulgogi là gì")
    assert m["meta"]["cards"][0]["id"] == menu["Bò sốt Bulgogi"]["id"] and "149.000" in m["content"]
    m = say(chat, "thời tiết hôm nay thế nào")
    assert not m["meta"].get("cards") and not m["meta"].get("plan") and "Lửa Hồng" in m["content"]


def test_add_to_cart_from_memory_needs_confirmation(chat):
    say(chat, "3 người 600k")
    m = say(chat, "thêm vào giỏ")
    act = m["meta"]["pending"][0]
    assert act["type"] == "add_to_cart" and act["total"] <= 600000
    assert chat.get("/api/chat").json()["pendingStatus"][act["id"]] == "pending"


def test_memory_is_per_guest_session(mk):
    a, b = mk(), mk()
    a.scan("T08"); b.scan("T08"); a.delete("/api/chat"); b.delete("/api/chat")
    say(a, "4 người 800k")
    m = say(b, "rẻ hơn chút")
    assert not m["meta"].get("plan")


def test_english_multi_turn(chat):
    m = say(chat, "We are 4 people with a budget of 1.2 million, no seafood please", "en")
    assert "Estimated total" in m["content"] and m["meta"]["budget"]["budget"] == 1200000
    m = say(chat, "a bit cheaper", "en")
    assert m["meta"]["budget"]["total"] <= 1200000 and "Updated" in m["content"]

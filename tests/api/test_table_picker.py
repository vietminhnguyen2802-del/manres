"""Choosing a table without a QR session (manual number / PIN), rate limiting, PIN admin, password resets."""
import uuid
import pytest, requests
from test_accounts_deploy import _run, needs_build, new_staff


def pins(admin):
    return {t["table_number"]: t["pin"] for t in admin.get("/api/admin/tables").json()["tables"]}


def test_manual_table_number_is_normalised(mk):
    c = mk()
    assert c.get("/api/session").json() == {"table": None, "pinRequired": False}
    for typed, want in (("5", "T05"), ("t7", "T07"), ("T03", "T03"), (" 10 ", "T10")):
        r = c.post("/api/session", {"table": typed})
        assert r.status_code == 200, (typed, r.text)
        assert r.json()["table"]["number"] == want
    assert c.post("/api/session", {"table": "T99"}).status_code == 404


def test_wrong_key_or_pin_rejected_and_table_kept(mk, admin, menu):
    c = mk(); c.scan("T03")
    assert c.post("/api/session", {"table": "T09", "k": "nope"}).json()["error"] == "invalid_qr_key"
    assert c.post("/api/session", {"table": "T09", "pin": "000000" if pins(admin)["T09"] != "000000" else "111111"}).json()["error"] == "invalid_pin"
    assert c.get("/api/session").json()["table"]["number"] == "T03"  # failed attempts never move the guest
    r = c.post("/api/orders", {"items": [{"productId": menu["Trà đào"]["id"], "quantity": 1}], "guests": 1, "table": "T09", "tableId": 9})
    assert c.get(f"/api/orders/{r.json()['id']}").json()["table_number"] == "T03"
    assert c.post("/api/session", {"table": "T09", "pin": pins(admin)["T09"]}).json()["table"]["number"] == "T09"
    assert c.post("/api/session", {"table": "T09", "pin": "12ab"}).status_code == 422


def test_rate_limit_per_session(mk):
    c = mk()
    for _ in range(5):
        assert c.post("/api/session", {"table": "T98"}).status_code == 404
    r = c.post("/api/session", {"table": "T01"})  # even a correct table is blocked now
    assert r.status_code == 429 and r.json()["error"] == "too_many_attempts"
    assert c.get("/api/session").json()["table"] is None
    assert mk().post("/api/session", {"table": "T01"}).status_code == 200  # other guests unaffected


def test_admin_rotates_table_pin(admin, staff):
    t = next(x for x in admin.get("/api/admin/tables").json()["tables"] if x["table_number"] == "T08")
    assert len(t["pin"]) == 6 and t["pin"].isdigit()
    r = admin.post(f"/api/admin/tables/{t['id']}/pin")
    assert r.status_code == 200 and r.json()["pin"].isdigit() and len(r.json()["pin"]) == 6
    assert pins(admin)["T08"] == r.json()["pin"]
    assert staff.post(f"/api/admin/tables/{t['id']}/pin").status_code == 403
    sheet = admin.get("/api/admin/tables/qr").json()["tables"]
    assert next(x for x in sheet if x["table"] == "T08")["pin"] == r.json()["pin"]


def test_admin_resets_staff_password_and_signs_out_old_sessions(admin, mk):
    user, email = new_staff(admin)
    s = mk(); s.login(email, "staffpass1")
    assert admin.patch(f"/api/admin/users/{user['id']}", {"password": "short"}).status_code == 422
    assert admin.patch(f"/api/admin/users/{user['id']}", {}).status_code == 422
    assert admin.patch(f"/api/admin/users/{user['id']}", {"password": "resetpass9"}).status_code == 200
    assert s.get("/api/staff/stats").status_code == 401
    assert mk().post("/api/auth/login", {"email": email, "password": "staffpass1"}).status_code == 401
    mk().login(email, "resetpass9")
    me = admin.get("/api/auth/me").json()["user"]
    assert admin.patch(f"/api/admin/users/{me['id']}", {"password": "whatever99"}).status_code == 403


def test_self_password_change_keeps_this_session_only(admin, mk):
    _, email = new_staff(admin, "selfpass11")
    a, b = mk(), mk()
    a.login(email, "selfpass11"); b.login(email, "selfpass11")
    assert a.post("/api/auth/password", {"currentPassword": "selfpass11", "newPassword": "selfpass22"}).status_code == 200
    assert a.get("/api/staff/stats").status_code == 200  # fresh cookie for the browser that changed it
    assert b.get("/api/staff/stats").status_code == 401  # other sessions signed out


@needs_build
def test_pin_required_mode():
    secrets = {"JWT_SECRET": uuid.uuid4().hex * 2, "TABLE_SESSION_SECRET": uuid.uuid4().hex * 2, "QR_KEY_REQUIRED": "true"}
    p, port = _run(secrets)
    base = f"http://127.0.0.1:{port}"
    try:
        for _ in range(60):
            try:
                if requests.get(base + "/api/menu", timeout=3).ok: break
            except requests.RequestException:
                pass
            import time; time.sleep(1)
        adm = requests.Session(); adm.post(base + "/api/auth/login", json={"email": "admin@demo.local", "password": "admin123"})
        tables = {t["table_number"]: t for t in adm.get(base + "/api/admin/tables").json()["tables"]}
        sheet = {t["table"]: t for t in adm.get(base + "/api/admin/tables/qr").json()["tables"]}
        g = requests.Session()
        assert g.get(base + "/api/session").json()["pinRequired"] is True
        r = g.post(base + "/api/session", json={"table": "T04"})
        assert r.status_code == 403 and r.json()["error"] == "pin_required"
        wrong = "000000" if tables["T04"]["pin"] != "000000" else "111111"
        assert g.post(base + "/api/session", json={"table": "T04", "pin": wrong}).json()["error"] == "invalid_pin"
        assert g.post(base + "/api/session", json={"table": "4", "pin": tables["T04"]["pin"]}).json()["table"]["number"] == "T04"
        k = sheet["T06"]["url"].split("k=")[1]
        assert requests.post(base + "/api/session", json={"table": "T06", "k": k}).json()["table"]["number"] == "T06"
    finally:
        p.terminate(); p.wait(10)

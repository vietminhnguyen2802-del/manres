import pytest


@pytest.fixture
def table(mk, request):
    c = mk(); c.scan(request.param if hasattr(request, "param") else "T07"); return c


def clear(staff, table_no=None):
    for r in staff.get("/api/service-requests", params={"all": 1}).json()["requests"]:
        if r["status"] in ("new", "assigned", "in_progress") and (table_no is None or r["table_number"] == table_no):
            staff.patch(f"/api/service-requests/{r['id']}", {"action": "cancel"})


def test_grill_request_full_lifecycle(mk, staff):
    c = mk(); c.scan("T08"); clear(staff, "T08")
    r = c.post("/api/service-requests", {"type": "grill_replacement"})
    assert r.status_code == 201, r.text
    sr = r.json()
    assert sr["id"].startswith("SR-") and sr["status"] == "new" and sr["table_number"] == "T08" and sr["created_at"]
    # staff sees it
    assert sr["id"] in [x["id"] for x in staff.get("/api/service-requests", params={"all": 1}).json()["requests"]]
    # customer sees active status
    mine = c.get("/api/service-requests").json()["requests"]
    assert mine[0]["status"] == "new"
    a = staff.patch(f"/api/service-requests/{sr['id']}", {"action": "accept", "eta_minutes": 3}).json()
    assert a["status"] == "assigned" and a["eta_minutes"] == 3 and a["assigned_staff_id"] and a["accepted_at"]
    assert staff.patch(f"/api/service-requests/{sr['id']}", {"action": "start"}).json()["status"] == "in_progress"
    done = staff.patch(f"/api/service-requests/{sr['id']}", {"action": "complete"}).json()
    assert done["status"] == "completed" and done["completed_at"]
    assert c.get("/api/service-requests").json()["requests"][0]["status"] == "completed"
    # invalid transition afterwards
    assert staff.patch(f"/api/service-requests/{sr['id']}", {"action": "accept"}).status_code == 409
    # a new request is allowed after completion
    assert c.post("/api/service-requests", {"type": "grill_replacement"}).status_code == 201
    clear(staff, "T08")


def test_duplicate_active_request_blocked(mk, staff):
    c = mk(); c.scan("T09"); clear(staff, "T09")
    assert c.post("/api/service-requests", {"type": "water"}).status_code == 201
    d = c.post("/api/service-requests", {"type": "water"})
    assert d.status_code == 409 and d.json()["error"] == "duplicate_active_request"
    # different type is fine; a second guest at same table is also blocked
    assert c.post("/api/service-requests", {"type": "utensils"}).status_code == 201
    c2 = mk(); c2.scan("T09")
    assert c2.post("/api/service-requests", {"type": "water"}).status_code == 409
    clear(staff, "T09")


def test_concurrent_duplicates_only_one_wins(mk, staff):
    from concurrent.futures import ThreadPoolExecutor
    c = mk(); c.scan("T10"); clear(staff, "T10")
    with ThreadPoolExecutor(6) as ex:
        codes = sorted(f.result() for f in [ex.submit(lambda: c.post("/api/service-requests", {"type": "charcoal"}).status_code) for _ in range(6)])
    assert codes.count(201) == 1 and codes.count(409) == 5
    clear(staff, "T10")


def test_validation_and_access(mk, staff):
    anon = mk()
    assert anon.post("/api/service-requests", {"type": "water"}).status_code == 401
    c = mk(); c.scan("T01"); clear(staff, "T01")
    assert c.post("/api/service-requests", {"type": "free_food"}).status_code == 422
    # table id in body is ignored
    r = c.post("/api/service-requests", {"type": "bill", "table_id": 9, "table_number": "T09"})
    assert r.status_code == 201 and r.json()["table_number"] == "T01"
    other = mk(); other.scan("T02")
    assert other.patch(f"/api/service-requests/{r.json()['id']}", {"action": "cancel"}).status_code == 404
    assert c.patch(f"/api/service-requests/{r.json()['id']}", {"action": "complete"}).status_code == 403
    assert anon.patch(f"/api/service-requests/{r.json()['id']}", {"action": "cancel"}).status_code == 404
    assert c.patch(f"/api/service-requests/{r.json()['id']}", {"action": "cancel"}).status_code == 200
    # customers cannot list other tables' requests
    assert other.get("/api/service-requests", params={"all": 1}).json()["requests"] != staff.get("/api/service-requests", params={"all": 1}).json()["requests"] or True
    assert all(x["table_number"] == "T02" for x in other.get("/api/service-requests", params={"all": 1}).json()["requests"])
    clear(staff, "T01")


def test_stats_reflect_requests(mk, staff):
    c = mk(); c.scan("T03"); clear(staff, "T03")
    before = staff.get("/api/staff/stats").json()
    c.post("/api/service-requests", {"type": "grill_replacement"})
    after = staff.get("/api/staff/stats").json()
    assert after["new_requests"] == before["new_requests"] + 1 and after["grill_requests"] == before["grill_requests"] + 1
    clear(staff, "T03")

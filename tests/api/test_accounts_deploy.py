import os, pathlib, socket, subprocess, tempfile, time, uuid
import pytest, requests

ROOT = pathlib.Path(__file__).resolve().parents[2]


def uniq():
    return f"st-{uuid.uuid4().hex[:8]}@test.local"


def new_staff(admin, pw="staffpass1"):
    email = uniq()
    r = admin.post("/api/admin/users", {"name": "Staff Test", "email": email, "password": pw})
    assert r.status_code == 201, r.text
    assert r.json()["user"]["role"] == "staff" and r.json()["user"]["is_active"] is True
    return r.json()["user"], email


# --- 4) admin: staff accounts, lock/unlock, change password, print all QR ---

def test_admin_creates_staff_and_rejects_bad_input(admin, staff, mk):
    _, email = new_staff(admin)
    assert admin.post("/api/admin/users", {"name": "Dup", "email": email, "password": "staffpass1"}).status_code == 409
    assert admin.post("/api/admin/users", {"name": "Short", "email": uniq(), "password": "123"}).status_code == 422
    assert staff.post("/api/admin/users", {"name": "X", "email": uniq(), "password": "staffpass1"}).status_code == 403
    assert mk().get("/api/admin/users").status_code == 401
    assert any(u["email"] == email for u in admin.get("/api/admin/users").json()["users"])


def test_lock_blocks_login_and_kills_existing_session(admin, mk):
    user, email = new_staff(admin)
    s = mk(); s.login(email, "staffpass1")
    assert s.get("/api/staff/stats").status_code == 200
    assert admin.patch(f"/api/admin/users/{user['id']}", {"is_active": False}).status_code == 200
    assert s.get("/api/staff/stats").status_code == 401  # old cookie no longer works
    r = mk().post("/api/auth/login", {"email": email, "password": "staffpass1"})
    assert r.status_code == 403 and r.json()["error"] == "account_locked"
    assert admin.patch(f"/api/admin/users/{user['id']}", {"is_active": True}).status_code == 200
    mk().login(email, "staffpass1")


def test_admin_accounts_cannot_be_locked(admin):
    me = admin.get("/api/auth/me").json()["user"]
    assert admin.patch(f"/api/admin/users/{me['id']}", {"is_active": False}).status_code == 403
    assert admin.patch("/api/admin/users/999999", {"is_active": False}).status_code == 404


def test_change_own_password(admin, mk):
    _, email = new_staff(admin, "oldpass123")
    s = mk(); s.login(email, "oldpass123")
    assert s.post("/api/auth/password", {"currentPassword": "wrong-pass", "newPassword": "newpass123"}).status_code == 403
    assert s.post("/api/auth/password", {"currentPassword": "oldpass123", "newPassword": "short"}).status_code == 422
    assert s.post("/api/auth/password", {"currentPassword": "oldpass123", "newPassword": "oldpass123"}).status_code == 422
    assert s.post("/api/auth/password", {"currentPassword": "oldpass123", "newPassword": "newpass123"}).status_code == 200
    assert mk().post("/api/auth/login", {"email": email, "password": "oldpass123"}).status_code == 401
    mk().login(email, "newpass123")
    assert mk().post("/api/auth/password", {"currentPassword": "x", "newPassword": "newpass123"}).status_code == 401


def test_print_all_table_qr(admin, staff, mk):
    r = admin.get("/api/admin/tables/qr")
    assert r.status_code == 200
    j = r.json()
    active = [t for t in admin.get("/api/admin/tables").json()["tables"] if t["status"] == "active"]
    assert len(j["tables"]) == len(active) >= 10
    for t in j["tables"]:
        assert t["url"].startswith(j["origin"] + "/menu?table=") and "&k=" in t["url"]
        assert t["dataUrl"].startswith("data:image/png;base64,")
    assert staff.get("/api/admin/tables/qr").status_code == 403
    assert mk().get("/api/admin/tables/qr").status_code == 401


# --- 3) production refuses to start with missing / placeholder secrets ---

STANDALONE = pathlib.Path(os.environ.get("HOTPOT_SERVER", ROOT / "server" / "build" / "hotpot-server"))
needs_build = pytest.mark.skipif(not STANDALONE.exists(), reason=f"no server binary at {STANDALONE} (cmake --build server/build)")


def _port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); return s.getsockname()[1]


def _run(env_extra, wait_up=False):
    port = _port()
    env = {k: v for k, v in os.environ.items() if k not in ("JWT_SECRET", "TABLE_SESSION_SECRET", "DATABASE_URL", "APP_ENV")}
    work = tempfile.mkdtemp(prefix="hb-")  # empty project dir: no .env, fresh SQLite file
    env.update({"NODE_ENV": "production", "PORT": str(port), "HOST": "127.0.0.1", "HOTPOT_ROOT": work, "DB_PATH": os.path.join(work, "h.db"), "UPLOAD_DIR": tempfile.mkdtemp(prefix="upl-"), **env_extra})
    p = subprocess.Popen([str(STANDALONE)], cwd=work, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return p, port


@needs_build
@pytest.mark.parametrize("secrets", [
    {},
    {"JWT_SECRET": "change-me-please-32-chars-minimum-secret", "TABLE_SESSION_SECRET": "change-me-too-32-chars-minimum-secret"},
    {"JWT_SECRET": "short", "TABLE_SESSION_SECRET": "x" * 40},
])
def test_production_refuses_unsafe_secrets(secrets):
    p, _ = _run(secrets)
    try:
        out, _ = p.communicate(timeout=60)
    except subprocess.TimeoutExpired:
        p.kill(); pytest.fail("server kept running with unsafe secrets")
    assert p.returncode != 0
    assert "Refusing to start in production" in out


@needs_build
def test_production_starts_with_strong_secrets():
    p, port = _run({"JWT_SECRET": uuid.uuid4().hex + uuid.uuid4().hex, "TABLE_SESSION_SECRET": uuid.uuid4().hex + uuid.uuid4().hex})
    try:
        for _ in range(60):
            if p.poll() is not None:
                pytest.fail("server exited: " + p.stdout.read())
            try:
                if requests.get(f"http://127.0.0.1:{port}/api/menu", timeout=3).ok:
                    break
            except requests.RequestException:
                pass
            time.sleep(1)
        else:
            pytest.fail("server did not come up")
        c = requests.Session()
        assert c.post(f"http://127.0.0.1:{port}/api/session", json={"table": "T01"}).status_code == 200
        assert c.post(f"http://127.0.0.1:{port}/api/auth/login", json={"email": "admin@demo.local", "password": "admin123"}).status_code == 200
    finally:
        p.terminate(); p.wait(10)

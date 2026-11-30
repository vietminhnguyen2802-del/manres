import os, signal, shutil, subprocess, time, pathlib
import pytest, requests

ROOT = pathlib.Path(__file__).resolve().parents[1]
BASE = os.environ.get("BASE_URL", "http://localhost:3200")


def _up():
    try:
        return requests.get(BASE + "/api/menu", timeout=3).ok
    except Exception:
        return False


SERVER_BIN = pathlib.Path(os.environ.get("HOTPOT_SERVER", ROOT / "server" / "build" / "hotpot-server"))
TEST_DB = ROOT / ".data" / "test.db"


@pytest.fixture(scope="session", autouse=True)
def server():
    """Uses BASE_URL if reachable; otherwise starts the C++ server on a fresh SQLite file (or TEST_DATABASE_URL)."""
    if os.environ.get("BASE_URL") or _up():
        yield BASE
        return
    for suffix in ("", "-wal", "-shm", ".lock"):
        pathlib.Path(f"{TEST_DB}{suffix}").unlink(missing_ok=True)
    shutil.rmtree(ROOT / ".data" / "test-uploads", ignore_errors=True)
    env = {**os.environ, "APP_ENV": "development", "HOST": "127.0.0.1", "PORT": "3200", "DB_PATH": str(TEST_DB),
           "UPLOAD_DIR": str(ROOT / ".data" / "test-uploads"), "ANTHROPIC_API_KEY": "", "HOTPOT_ROOT": str(ROOT)}
    env.pop("DATABASE_URL", None)
    if os.environ.get("TEST_DATABASE_URL"):  # run the same suite against PostgreSQL
        env["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
    (ROOT / ".logs").mkdir(exist_ok=True)
    log = open(ROOT / ".logs" / "test-server.log", "w")
    p = subprocess.Popen([str(SERVER_BIN)], cwd=ROOT, env=env, stdout=log, stderr=log, start_new_session=True)
    for _ in range(90):
        if _up():
            break
        time.sleep(1)
    else:
        p.kill(); raise RuntimeError("test server did not start")
    yield BASE
    os.killpg(p.pid, signal.SIGTERM)


@pytest.fixture(scope="session")
def base():
    return BASE


class Client:
    def __init__(self, base):
        self.base, self.s = base, requests.Session()

    def req(self, m, path, **kw):
        return self.s.request(m, self.base + path, **kw)

    def get(self, p, **kw): return self.req("GET", p, **kw)
    def post(self, p, json=None, **kw): return self.req("POST", p, json=json, **kw)
    def patch(self, p, json=None, **kw): return self.req("PATCH", p, json=json, **kw)
    def put(self, p, json=None, **kw): return self.req("PUT", p, json=json, **kw)
    def delete(self, p, **kw): return self.req("DELETE", p, **kw)

    def scan(self, table="T05"):
        r = self.post("/api/session", {"table": table})
        assert r.status_code == 200, r.text
        return r.json()["table"]

    def login(self, email, pw):
        r = self.post("/api/auth/login", {"email": email, "password": pw})
        assert r.status_code == 200, r.text
        return r.json()["user"]


@pytest.fixture
def mk(base):
    return lambda: Client(base)


@pytest.fixture
def guest(mk):
    c = mk(); c.scan("T05"); return c


@pytest.fixture(scope="session")
def admin(base):
    c = Client(base); c.login("admin@demo.local", "admin123"); return c


@pytest.fixture(scope="session")
def staff(base):
    c = Client(base); c.login("staff@demo.local", "staff123"); return c


@pytest.fixture(scope="session")
def menu(base):
    return {p["name"]: p for p in requests.get(base + "/api/menu").json()["products"]}

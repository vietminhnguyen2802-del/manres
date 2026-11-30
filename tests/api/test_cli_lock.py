"""Database lock (D) and CLI .env loading (F), using the C++ hotpot-cli (SQLite file + <db>.lock with the owner PID)."""
import os, pathlib, subprocess, sys
import pytest

ROOT = pathlib.Path(__file__).resolve().parents[2]
CLI = pathlib.Path(os.environ.get("HOTPOT_CLI", ROOT / "server" / "build" / "hotpot-cli"))
SEED, SETPW = "seed", "set-password"
pytestmark = pytest.mark.skipif(not CLI.exists(), reason="build the C++ CLI first (cmake --build server/build)")


def workdir(tmp_path, env_lines=()):
    """A cwd that looks like the project (db/, public/) with its own .env."""
    (tmp_path / "db").symlink_to(ROOT / "db")
    (tmp_path / "public").symlink_to(ROOT / "public")
    (tmp_path / ".env").write_text("\n".join(env_lines) + "\n")
    return tmp_path


def run(script, cwd, *args, env=None):
    e = {k: v for k, v in os.environ.items() if k not in ("DB_PATH", "DATABASE_URL", "UPLOAD_DIR", "HOTPOT_ROOT")}
    e.update(env or {})
    return subprocess.run([str(CLI), script, *args], cwd=cwd, env=e, capture_output=True, text=True, timeout=180)


def test_seed_reads_dotenv(tmp_path):
    data = tmp_path / "custom.db"
    wd = workdir(tmp_path, [f"DB_PATH={data}"])
    r = run(SEED, wd)
    assert r.returncode == 0, r.stderr + r.stdout
    assert "Seeded demo data: 37 products" in r.stdout and str(data) in r.stdout
    assert data.exists()
    assert not (wd / ".data").exists()  # did not fall back to ./.data
    assert not pathlib.Path(f"{data}.lock").exists()  # lock released on exit


def test_seed_refuses_while_another_process_holds_the_lock(tmp_path):
    data = tmp_path / "pg.db"
    wd = workdir(tmp_path, [f"DB_PATH={data}"])
    assert run(SEED, wd).returncode == 0
    holder = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    try:
        pathlib.Path(f"{data}.lock").write_text(str(holder.pid))
        r = run(SEED, wd)
        assert r.returncode != 0
        assert f"in use by process {holder.pid}" in r.stderr
        assert data.exists()  # data was not wiped
        r = run(SETPW, wd, "admin@demo.local", "newpass123", env={"DB_PATH": str(data)})
        assert r.returncode != 0 and "in use by process" in r.stderr
    finally:
        holder.kill(); holder.wait()
    # Stale lock (dead PID) is taken over.
    r = run(SEED, wd)
    assert r.returncode == 0, r.stderr


def test_set_password_cli(tmp_path):
    data = tmp_path / "pg.db"
    wd = workdir(tmp_path, [f"DB_PATH={data}"])
    assert run(SEED, wd).returncode == 0
    env = {"DB_PATH": str(data)}  # set-password reads .env from the project, so pass the test DB explicitly
    assert run(SETPW, wd, "admin@demo.local", "short", env=env).returncode != 0
    r = run(SETPW, wd, "nobody@x.local", "longenough1", env=env)
    assert r.returncode != 0 and "no user" in r.stderr
    r = run(SETPW, wd, "ADMIN@demo.local", "newpass123", env=env)
    assert r.returncode == 0 and "Password updated for admin@demo.local (admin)" in r.stdout, r.stderr
    r = run(SETPW, wd, "new.staff@x.local", "staffpass1", "--create-staff", "New Staff", env=env)
    assert r.returncode == 0 and "Created staff account new.staff@x.local" in r.stdout, r.stderr
    assert not pathlib.Path(f"{data}.lock").exists()  # closed the DB and released the lock
    r = run(SETPW, wd, "nobody@x.local", "longenough1", env={"DB_PATH": str(tmp_path / "missing.db")})
    assert r.returncode != 0 and "no database at" in r.stderr


def test_running_test_server_holds_a_lock():
    lock = ROOT / ".data" / "test.db.lock"
    if not lock.exists():
        pytest.skip("test server was started externally (BASE_URL)")
    pid = int(lock.read_text())
    os.kill(pid, 0)  # owner is alive

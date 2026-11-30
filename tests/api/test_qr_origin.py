"""Address printed into table QR codes: APP_URL, else the request host, else the LAN IP when admin is opened via localhost."""
import ipaddress, uuid
from urllib.parse import urlparse
import pytest, requests
from test_accounts_deploy import _run, needs_build


def _server(extra):
    secrets = {"JWT_SECRET": uuid.uuid4().hex * 2, "TABLE_SESSION_SECRET": uuid.uuid4().hex * 2, "COOKIE_SECURE": "false", **extra}
    p, port = _run(secrets)
    base = f"http://127.0.0.1:{port}"
    for _ in range(60):
        try:
            if requests.get(base + "/api/menu", timeout=3).ok: break
        except requests.RequestException:
            pass
        import time; time.sleep(0.5)
    s = requests.Session()
    assert s.post(base + "/api/auth/login", json={"email": "admin@demo.local", "password": "admin123"}).status_code == 200
    return p, port, base, s


def _get(s, url, **headers):
    # requests matches cookies against an overridden Host header, so send the session cookie explicitly
    return s.get(url, headers={**headers, "Cookie": f"auth={s.cookies['auth']}"}).json()


@needs_build
def test_loopback_admin_gets_lan_ip_or_a_warning():
    p, port, base, s = _server({"APP_URL": ""})
    try:
        for path in ("/api/admin/tables/1/qr", "/api/admin/tables/qr"):
            for host in (f"localhost:{port}", f"127.0.0.1:{port}"):
                j = _get(s, base + path, Host=host)
                assert j["originSource"] in ("lan-auto", "loopback")
                if j["originSource"] == "lan-auto":
                    u = urlparse(j["origin"])
                    ip = ipaddress.ip_address(u.hostname)
                    assert not ip.is_loopback and not ip.is_link_local and u.port == port
                    assert "localhost" not in j["origin"] and j["originWarning"] is False
                else:
                    assert j["originWarning"] is True
                urls = [j["url"]] if "url" in j else [t["url"] for t in j["tables"]]
                assert all(x.startswith(j["origin"] + "/menu?table=") for x in urls)
    finally:
        p.terminate(); p.wait(10)


@needs_build
def test_request_host_and_app_url_win():
    p, port, base, s = _server({"APP_URL": ""})
    try:
        j = _get(s, base + "/api/admin/tables/1/qr", Host="192.168.1.60:3100")
        assert (j["origin"], j["originSource"], j["originWarning"]) == ("http://192.168.1.60:3100", "request", False)
        assert j["url"].startswith("http://192.168.1.60:3100/menu?table=T01&k=")
        j = _get(s, base + "/api/admin/tables/1/qr", **{"X-Forwarded-Host": "order.example.vn", "X-Forwarded-Proto": "https"})
        assert (j["origin"], j["originSource"]) == ("https://order.example.vn", "request")
    finally:
        p.terminate(); p.wait(10)
    p, port, base, s = _server({"APP_URL": "https://order.example.vn/"})
    try:
        for host in (f"localhost:{port}", "192.168.1.60:3100"):
            j = _get(s, base + "/api/admin/tables/qr", Host=host)
            assert (j["origin"], j["originSource"], j["originWarning"], j["appUrlSet"]) == ("https://order.example.vn", "APP_URL", False, True)
    finally:
        p.terminate(); p.wait(10)


@needs_build
def test_inside_docker_never_uses_container_ip():
    p, port, base, s = _server({"APP_URL": "", "HOTPOT_IN_DOCKER": "1"})
    try:
        j = _get(s, base + "/api/admin/tables/1/qr", Host=f"localhost:{port}")
        assert j["originSource"] == "loopback" and j["originWarning"] is True
    finally:
        p.terminate(); p.wait(10)

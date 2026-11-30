URL = "/api/admin/settings/menu-card"


def test_menu_card_requires_admin(mk, staff, guest):
    assert mk().get(URL).status_code == 401
    assert guest.put(URL, {}).status_code == 401
    assert staff.get(URL).status_code == 403
    assert staff.put(URL, {}).status_code == 403
    assert staff.delete(URL).status_code == 403


def test_menu_card_validation(admin):
    base = admin.get(URL).json()["defaults"]
    bad = [
        {**base, "theme": "neon"},
        {**base, "title": "x" * 25},
        {**base, "heroSlug": "../etc"},
        {**base, "groups": []},
        {**base, "groups": [{"key": "hotpot", "label": "A", "limit": 3}, {"key": "hotpot", "label": "B", "limit": 3}]},
        {**base, "groups": [{"key": "hotpot", "label": "A", "limit": 99}]},
        {**base, "circles": ["a", "b", "c", "d"]},
        {**base, "price": 1},  # unknown keys rejected: prices can never be set here
    ]
    for b in bad:
        r = admin.put(URL, b)
        assert r.status_code == 422, (b, r.text)


def test_menu_card_save_read_reset(admin, menu):
    assert admin.delete(URL).status_code == 200
    d = admin.get(URL).json()
    assert d["saved"] is False and d["config"] == d["defaults"]
    cfg = {**d["defaults"], "theme": "ember", "heroSlug": "lau-kim-chi", "title": "LỬA HỒNG Q9",
           "groups": [{"key": "grill", "label": "Đồ nướng", "limit": 4}], "exclude": ["nam-bo"], "circles": ["tom-nuong"], "showPin": False}
    r = admin.put(URL, cfg)
    assert r.status_code == 200, r.text
    got = admin.get(URL).json()
    assert got["saved"] is True and got["config"] == cfg
    assert admin.delete(URL).json()["config"] == d["defaults"]
    assert admin.get(URL).json()["saved"] is False

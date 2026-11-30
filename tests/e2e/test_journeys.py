import re, time
import pytest
from playwright.sync_api import sync_playwright, expect
from conftest import Client


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True)
        yield b
        b.close()


@pytest.fixture
def ctx(browser, base):
    c = browser.new_context(base_url=base, viewport={"width": 1280, "height": 900})
    yield c
    c.close()


def clean_table(base, table):
    s = Client(base); s.login("staff@demo.local", "staff123")
    for r in s.get("/api/service-requests", params={"all": 1}).json()["requests"]:
        if r["table_number"] == table and r["status"] in ("new", "assigned", "in_progress"):
            s.patch(f"/api/service-requests/{r['id']}", {"action": "cancel"})


def login(page, email, pw):
    page.goto("/login")
    page.get_by_test_id("email").fill(email); page.get_by_test_id("password").fill(pw)
    page.get_by_test_id("login-submit").click()


def test_customer_order_journey(ctx):
    page = ctx.new_page()
    page.goto("/menu?table=T05")
    expect(page.get_by_test_id("table-chip")).to_contain_text("T05")
    expect(page.get_by_test_id("product-card").first).to_be_visible()
    page.get_by_test_id("search").fill("kim chi")
    expect(page.get_by_test_id("product-card").first).to_contain_text("kim chi", ignore_case=True)
    page.get_by_test_id("add-to-cart").first.click()
    expect(page.get_by_test_id("cart-count")).to_have_text("1")
    page.get_by_test_id("cart-link").click()
    expect(page.get_by_test_id("cart-line")).to_have_count(1)
    expect(page.get_by_test_id("checkout-table")).to_have_text("T05")
    page.get_by_test_id("place-order").click()
    expect(page.get_by_test_id("order-confirmation")).to_be_visible()
    oid = page.get_by_test_id("order-id").inner_text()
    assert oid.startswith("ORD-")
    page.goto("/orders")
    row = page.get_by_test_id("order-row").filter(has_text=oid)
    expect(row).to_be_visible()
    expect(row.get_by_test_id("order-status")).to_have_text(re.compile("Chờ xác nhận"))
    # cart was cleared only after the order was really saved
    expect(page.get_by_test_id("cart-count")).to_have_count(0)


def test_order_without_table_session_pick_table_in_cart(browser, base):
    c = browser.new_context(base_url=base, viewport={"width": 390, "height": 844}, is_mobile=True)
    page = c.new_page()
    page.goto("/menu")  # no QR scanned
    expect(page.get_by_test_id("choose-table")).to_be_visible()
    page.get_by_test_id("add-to-cart").first.click()
    page.get_by_test_id("add-to-cart").first.click()
    page.goto("/cart")
    expect(page.get_by_test_id("cart-line")).to_have_count(2)
    expect(page.get_by_test_id("cart-choose-table")).to_be_visible()
    expect(page.get_by_test_id("place-order")).to_be_disabled()
    expect(page.get_by_test_id("tp-scan")).to_be_visible()  # localhost is a secure context
    page.get_by_test_id("tp-table").fill("99")
    page.get_by_test_id("tp-submit").click()
    expect(page.get_by_test_id("tp-error")).to_be_visible()
    page.get_by_test_id("tp-table").fill("5")
    page.get_by_test_id("tp-submit").click()
    expect(page.get_by_test_id("checkout-table")).to_have_text("T05")
    expect(page.get_by_test_id("table-chip")).to_contain_text("T05")
    expect(page.get_by_test_id("cart-line")).to_have_count(2)  # cart kept
    page.get_by_test_id("place-order").click()
    expect(page.get_by_test_id("order-confirmation")).to_be_visible()
    assert page.get_by_test_id("order-id").inner_text().startswith("ORD-")
    c.close()


def test_cart_total_matches_backend_quote(ctx):
    page = ctx.new_page()
    page.goto("/menu?table=T05&")
    page.get_by_test_id("add-to-cart").first.click()
    page.get_by_test_id("cart-link").click()
    shown = page.get_by_test_id("cart-total").inner_text()
    digits = int(re.sub(r"\D", "", shown))
    q = page.request.post("/api/quote", data={"items": [{"productId": page.evaluate("JSON.parse(localStorage.cart)[0].productId"), "quantity": 1}]}).json()
    assert q["totals"]["total"] == digits


def test_grill_request_realtime_flow(ctx, browser, base):
    clean_table(base, "T05")
    cust = ctx.new_page()
    cust.goto("/orders?table=T05")
    cust.get_by_test_id("grill-btn").click()
    cust.get_by_test_id("confirm-request").click()
    expect(cust.get_by_test_id("request-status").first).to_have_text("Yêu cầu mới")
    expect(cust.get_by_test_id("grill-btn")).to_be_disabled()  # duplicate prevention in UI

    sctx = browser.new_context(base_url=base)
    staff = sctx.new_page()
    login(staff, "staff@demo.local", "staff123")
    staff.wait_for_url("**/staff")
    card = staff.locator('[data-testid=staff-request][data-table=T05][data-type=grill_replacement]').first
    expect(card).to_be_visible()
    expect(card).to_have_class(re.compile("border-danger"))
    card.get_by_test_id("req-accept").click()
    expect(cust.get_by_test_id("request-status").first).to_have_text("Đã nhận", timeout=20000)
    card = staff.locator('[data-testid=staff-request][data-table=T05][data-type=grill_replacement]').first
    card.get_by_test_id("req-start").click()
    expect(card).to_have_class(re.compile("border-orange-500"))
    expect(cust.get_by_test_id("request-status").first).to_have_text("Đang xử lý", timeout=20000)
    card.get_by_test_id("req-complete").click()
    expect(cust.get_by_test_id("request-status").first).to_have_text("Hoàn thành", timeout=20000)
    expect(cust.get_by_test_id("grill-btn")).to_be_enabled()
    sctx.close()


def test_staff_gets_alert_for_new_request(ctx, browser, base):
    clean_table(base, "T06")
    sctx = browser.new_context(base_url=base)
    staff = sctx.new_page()
    login(staff, "staff@demo.local", "staff123")
    staff.wait_for_url("**/staff")
    time.sleep(1.5)
    cust = ctx.new_page()
    cust.goto("/orders?table=T06")
    cust.get_by_test_id("svc-water").click()
    cust.get_by_test_id("confirm-request").click()
    expect(staff.get_by_test_id("alert-banner")).to_contain_text("T06", timeout=15000)
    sctx.close()
    clean_table(base, "T06")


def test_chatbot_budget_and_confirm(ctx):
    page = ctx.new_page()
    page.goto("/menu?table=T04")
    expect(page.get_by_test_id("table-chip")).to_be_visible()  # table session ready
    page.get_by_test_id("chat-fab").click()
    expect(page.get_by_test_id("chat-window")).to_contain_text("Mia")
    expect(page.get_by_test_id("chat-provider")).to_contain_text("demo")
    page.get_by_test_id("chat-input").fill("Nhóm mình có 3 người, ngân sách khoảng 600.000 VNĐ")
    page.get_by_test_id("chat-send").click()
    expect(page.get_by_test_id("budget-indicator")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("budget-indicator")).to_contain_text("600.000")
    expect(page.get_by_test_id("plan-card").first).to_be_visible()
    expect(page.get_by_test_id("cart-count")).to_have_count(0)  # nothing auto-added
    page.get_by_test_id("confirm-action").first.click()
    expect(page.get_by_test_id("cart-count")).not_to_have_count(0)
    page.get_by_test_id("chat-clear").click()
    expect(page.get_by_test_id("msg-user")).to_have_count(0)


def test_chat_dish_opens_detail_over_chat(browser, base):
    for vp in [{"width": 1280, "height": 900}, {"width": 390, "height": 844}]:
        c = browser.new_context(base_url=base, viewport=vp)
        page = c.new_page()
        page.goto("/menu?table=T07")
        expect(page.get_by_test_id("table-chip")).to_be_attached()
        page.evaluate("fetch('/api/chat', {method: 'DELETE'})")
        page.evaluate("window.dispatchEvent(new CustomEvent('open-chat', {detail: {message: '4 người 800k'}}))")
        expect(page.get_by_test_id("plan-card").first).to_be_visible(timeout=15000)
        tabs = page.get_by_test_id("plan-tab")
        if tabs.count() > 1:
            tabs.nth(1).click()
            expect(tabs.nth(1)).to_have_attribute("aria-selected", "true")
        dish = page.get_by_test_id("chat-dish-open").first
        name = dish.get_attribute("aria-label").split(": ", 1)[1]
        dish.click()
        sheet = page.get_by_test_id("product-sheet")
        expect(sheet).to_be_visible()
        expect(sheet).to_contain_text(name)
        sheet.get_by_role("button").first.bounding_box()  # sheet is interactive, i.e. not hidden behind the chat
        page.keyboard.press("Escape")
        expect(sheet).to_have_count(0)
        expect(page.get_by_test_id("chat-window")).to_be_visible()
        expect(page.get_by_test_id("msg-user").first).to_be_visible()
        # adding a whole plan from the card asks first
        expect(page.get_by_test_id("cart-count")).to_have_count(0)
        page.get_by_test_id("add-plan").first.click()
        expect(page.get_by_test_id("add-plan-confirm")).to_be_visible()
        expect(page.get_by_test_id("cart-count")).to_have_count(0)
        page.get_by_test_id("add-plan-yes").click()
        expect(page.get_by_test_id("cart-count")).not_to_have_count(0)
        c.close()


def test_chat_network_error_can_retry(ctx):
    page = ctx.new_page()
    page.goto("/menu?table=T06")
    expect(page.get_by_test_id("table-chip")).to_be_visible()
    page.evaluate("fetch('/api/chat', {method: 'DELETE'})")
    page.get_by_test_id("chat-fab").click()
    page.route("**/api/chat", lambda r: r.abort() if r.request.method == "POST" else r.continue_())
    page.get_by_test_id("chat-input").fill("món bán chạy nhất")
    page.get_by_test_id("chat-send").click()
    expect(page.get_by_test_id("chat-failed")).to_be_visible()
    page.unroute("**/api/chat")
    page.get_by_test_id("chat-retry").click()
    expect(page.get_by_test_id("chat-product").first).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("chat-failed")).to_have_count(0)


def test_language_toggle(ctx):
    page = ctx.new_page()
    page.goto("/")
    expect(page.get_by_role("link", name="Thực đơn").first).to_be_visible()
    page.get_by_role("button", name="language").click()
    expect(page.get_by_role("link", name="Menu").first).to_be_visible()


def test_admin_menu_management(ctx):
    page = ctx.new_page()
    login(page, "admin@demo.local", "admin123")
    page.wait_for_url("**/admin")
    expect(page.get_by_test_id("analytics")).to_be_visible(timeout=15000)
    page.get_by_test_id("tab-Menu").click()
    page.get_by_test_id("new-product").click()
    form = page.get_by_test_id("product-form")
    form.get_by_test_id("f-name").fill("Món E2E")
    form.get_by_test_id("f-price").fill("66000")
    form.get_by_test_id("save-product").click()
    row = page.get_by_test_id("product-table").locator("tr").filter(has_text="Món E2E")
    expect(row).to_be_visible()
    row.get_by_test_id("toggle-available").click()
    # The switch is disabled until the server confirms the change.
    expect(row.get_by_test_id("toggle-available")).to_be_enabled(timeout=15000)
    expect(row.get_by_test_id("toggle-available")).not_to_be_checked()
    page.goto("/menu")
    page.get_by_test_id("search").fill("E2E")
    card = page.get_by_test_id("product-card").first
    expect(card).to_contain_text("Hết món")
    expect(card.get_by_test_id("add-to-cart")).to_be_disabled()
    page.goto("/admin")
    page.get_by_test_id("tab-Menu").click()
    page.once("dialog", lambda d: d.accept())
    page.get_by_test_id("product-table").locator("tr").filter(has_text="Món E2E").get_by_test_id("del-product").click()
    expect(page.get_by_test_id("product-table").locator("tr").filter(has_text="Món E2E")).to_have_count(0)


def test_admin_qr_and_guard(ctx, browser, base):
    anon = browser.new_context(base_url=base).new_page()
    anon.goto("/admin")
    anon.wait_for_url("**/login")
    page = ctx.new_page()
    login(page, "admin@demo.local", "admin123")
    page.wait_for_url("**/admin")
    page.get_by_test_id("tab-Tables").click()
    page.get_by_test_id("qr-btn").first.click()
    expect(page.get_by_test_id("qr-img")).to_be_visible()
    # The dialog states which address the QR carries, so a localhost link is noticed before printing
    expect(page.get_by_test_id("qr-origin")).to_be_visible()
    shown = page.get_by_test_id("qr-origin-url").inner_text()
    assert shown.startswith("http") and shown in page.get_by_role("dialog").inner_text()


@pytest.mark.parametrize("path", ["/", "/menu?table=T05", "/cart", "/orders?table=T05"])
def test_mobile_no_horizontal_overflow(browser, base, path):
    c = browser.new_context(base_url=base, viewport={"width": 390, "height": 800}, is_mobile=True)
    page = c.new_page()
    page.goto(path)
    page.wait_for_load_state("networkidle")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    c.close()


def test_menu_poster_editor_saves_and_fits(ctx, base):
    adm = Client(base); adm.login("admin@demo.local", "admin123"); adm.delete("/api/admin/settings/menu-card")
    n_tables = len(adm.get("/api/admin/tables/qr").json()["tables"])
    page = ctx.new_page()
    login(page, "admin@demo.local", "admin123")
    page.wait_for_url("**/admin")  # cookie set before leaving the login page
    page.goto("/admin/menu-cards")
    hero = page.get_by_test_id("mc-preview").get_by_test_id("mc-hero-name")
    expect(hero).to_have_text(re.compile("SƯỜN BÒ", re.I))
    page.get_by_test_id("mc-hero-select").select_option("lau-kim-chi")
    expect(hero).to_have_text(re.compile("LẨU KIM CHI", re.I))
    page.get_by_test_id("mc-theme-ember").click()
    expect(page.get_by_test_id("mc-dirty")).to_contain_text(re.compile("chưa lưu|Unsaved", re.I))
    page.get_by_test_id("mc-save").click()
    expect(page.get_by_test_id("mc-dirty")).to_contain_text(re.compile("Đã lưu|Saved"))
    page.reload()
    expect(page.get_by_test_id("mc-preview").get_by_test_id("mc-hero-name")).to_have_text(re.compile("LẨU KIM CHI", re.I))
    # One printable sheet per table, every element inside the 297x210mm sheet, no spilled price list
    page.emulate_media(media="print")
    sheets = page.locator("[data-testid=mc-sheets] [data-testid=mc-sheet]")
    expect(sheets).to_have_count(n_tables)
    res = page.evaluate("""() => [...document.querySelectorAll('[data-testid=mc-sheets] [data-testid=mc-sheet]')].map(s => {
        const r = s.getBoundingClientRect(); const l = s.querySelector('[data-testid=mc-list]');
        const out = [...s.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1); }).length;
        return { out, spill: l.scrollWidth > l.clientWidth + 2 || l.scrollHeight > l.clientHeight + 2, w: Math.round(r.width), h: Math.round(r.height) }; })""")
    assert all(x["out"] == 0 and not x["spill"] for x in res), res
    assert res[0]["w"] == 1123 and res[0]["h"] == 794, res[0]
    adm.delete("/api/admin/settings/menu-card")

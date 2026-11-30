// /api/auth/* and /api/session (table sessions from QR or typed table number + PIN).
#include <map>
#include <mutex>
#include <regex>

#include "app.hpp"
#include "ba_data.hpp"
#include "crypto.hpp"
#include "http.hpp"
#include "routes.hpp"
#include "util.hpp"

using namespace drogon;

namespace hb {
namespace {

constexpr int AUTH_AGE = 7 * 86400, GUEST_AGE = 12 * 3600;

// Tiny in-memory sliding-window limiter (single instance, resets on restart).
class Limiter {
 public:
  bool limited(const std::string& key, size_t max, int64_t windowMs) { std::lock_guard<std::mutex> lk(m_); return recent(key, windowMs).size() >= max; }
  void record(const std::string& key, int64_t windowMs) { std::lock_guard<std::mutex> lk(m_); recent(key, windowMs).push_back(nowMs()); }

 private:
  std::vector<int64_t>& recent(const std::string& key, int64_t windowMs) {
    auto& a = store_[key];
    auto now = nowMs();
    a.erase(std::remove_if(a.begin(), a.end(), [&](int64_t t) { return now - t >= windowMs; }), a.end());
    return a;
  }
  std::mutex m_;
  std::map<std::string, std::vector<int64_t>> store_;
};
Limiter g_limiter;

bool requireKey() { return env("QR_KEY_REQUIRED") == "true"; }

// "5", "05", "t5" -> "T05"; anything else is passed through (upper-cased).
std::string normalizeTable(const std::string& s) {
  static const std::regex re("^[tT]?(\\d{1,2})$");
  auto t = trim(s);
  std::smatch m;
  if (std::regex_match(t, m, re)) return "T" + padStart(m[1].str(), 2, '0');
  return upper(t);
}

Json::Value tableJson(const std::optional<long long>& id, const std::optional<std::string>& num) {
  if (!id) return Json::Value();
  Json::Value t(Json::objectValue);
  t["id"] = Json::Int64(*id);
  t["number"] = num ? Json::Value(*num) : Json::Value();
  return t;
}

}  // namespace

void registerAuthRoutes() {
  app().registerHandler("/api/auth/login", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto email = v.email("email", true);
    auto pw = v.str("password", {.required = true, .min = 1, .max = 100});
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto u = db().one("SELECT * FROM users WHERE lower(email)=lower($1)", {*email});
    if (u.isNull() || !bcryptVerify(*pw, u["password_hash"].asString())) return cb(bad("invalid_credentials", 401));
    if (!u["is_active"].asBool()) return cb(bad("account_locked", 403));
    AuthUser au{u["id"].asInt64(), u["name"].asString(), u["email"].asString(), u["role"].asString()};
    Json::Value out(Json::objectValue);
    out["user"] = au.json();
    auto res = json(out);
    setCookie(res, "auth", signAuth(au, u["token_version"].asInt64()), AUTH_AGE);
    cb(res);
  }, {Post});

  app().registerHandler("/api/auth/logout", [](const Req&, Cb&& cb) {
    Json::Value out(Json::objectValue);
    out["ok"] = true;
    auto res = json(out);
    setCookie(res, "auth", "", 0);
    cb(res);
  }, {Post});

  app().registerHandler("/api/auth/me", [](const Req& req, Cb&& cb) {
    Json::Value out(Json::objectValue);
    auto u = getUser(req);
    out["user"] = u ? u->json() : Json::Value();
    cb(json(out));
  }, {Get});

  // Public sign-up always creates a customer; staff/admin are provisioned by admins only.
  app().registerHandler("/api/auth/register", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto name = v.str("name", {.required = true, .min = 1, .max = 80});
    auto email = v.email("email", true);
    auto phone = v.str("phone", {.max = 20});
    auto pw = v.str("password", {.required = true, .min = 6, .max = 100});
    if (!v.ok()) return cb(validationFailed(v.errors));
    if (!db().one("SELECT 1 AS x FROM users WHERE lower(email)=lower($1)", {*email}).isNull()) return cb(bad("email_taken", 409));
    auto u = db().one("INSERT INTO users(name,email,phone,password_hash,role) VALUES($1,$2,$3,$4,'customer') RETURNING id,name,email,role", {*name, *email, phone, bcryptHash(*pw, 10)});
    AuthUser au{u["id"].asInt64(), u["name"].asString(), u["email"].asString(), u["role"].asString()};
    Json::Value out(Json::objectValue);
    out["user"] = u;
    auto res = json(out, 201);
    setCookie(res, "auth", signAuth(au, 0), AUTH_AGE);
    cb(res);
  }, {Post});

  // Any logged-in user can change their own password; the current one is required.
  app().registerHandler("/api/auth/password", [](const Req& req, Cb&& cb) {
    auto u = getUser(req);
    if (!u) return cb(bad("unauthorized", 401));
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto cur = v.str("currentPassword", {.required = true, .min = 1, .max = 100});
    auto nw = v.str("newPassword", {.required = true, .min = 8, .max = 100});
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto row = db().one("SELECT password_hash FROM users WHERE id=$1", {u->id});
    if (row.isNull() || !bcryptVerify(*cur, row["password_hash"].asString())) return cb(bad("wrong_password", 403));
    if (*cur == *nw) return cb(bad("same_password", 422));
    // Other sessions of this account are signed out; this browser gets a fresh cookie.
    auto r = db().one("UPDATE users SET password_hash=$2, token_version=token_version+1 WHERE id=$1 RETURNING token_version", {u->id, bcryptHash(*nw, 10)});
    Json::Value out(Json::objectValue);
    out["ok"] = true;
    auto res = json(out);
    setCookie(res, "auth", signAuth(*u, r["token_version"].asInt64()), AUTH_AGE);
    cb(res);
  }, {Post});

  // Current guest/table session (no cookie => table null).
  app().registerHandler("/api/session", [](const Req& req, Cb&& cb) {
    auto g = getGuest(req);
    Json::Value out(Json::objectValue);
    out["table"] = g ? tableJson(g->tableId, g->tableNumber) : Json::Value();
    out["pinRequired"] = requireKey();
    cb(json(out));
  }, {Get});

  // Opens a table: from a scanned QR (table + k) or typed by the guest (table [+ pin]).
  // Afterwards only the signed cookie decides the table.
  app().registerHandler("/api/session", [](const Req& req, Cb&& cb) {
    constexpr int64_t WINDOW = 10 * 60 * 1000;
    constexpr size_t PER_SESSION = 5, PER_IP = 30;
    auto parsed = body(req);
    Json::Value b = parsed && parsed->isObject() ? *parsed : Json::Value(Json::objectValue);
    Validator v(b);
    auto table = v.str("table", {.trim = true, .pattern = "[A-Za-z0-9-]{1,10}"});
    auto k = v.str("k", {.max = 64});
    auto pin = v.str("pin", {.trim = true, .pattern = "\\d{4,8}"});
    if (!v.ok()) return cb(bad("validation_failed", 422));
    auto prev = getGuest(req);
    auto sid = prev ? prev->sid : uuid4();
    auto ipKey = "ip:" + clientIp(req), sidKey = "sid:" + sid;
    std::optional<long long> tableId;
    std::optional<std::string> tableNumber;

    if (table) {
      // Failures also (re)issue the guest cookie so the per-session counter follows a cookie-less client.
      auto keep = [&](const Res& res) {
        setCookie(res, "tsess", signGuest({sid, prev ? prev->tableId : std::nullopt, prev ? prev->tableNumber : std::nullopt}), GUEST_AGE);
        return res;
      };
      Json::Value pr(Json::objectValue);
      pr["pinRequired"] = requireKey();
      if (g_limiter.limited(sidKey, PER_SESSION, WINDOW) || g_limiter.limited(ipKey, PER_IP, WINDOW)) return cb(keep(bad("too_many_attempts", 429)));
      auto fail = [&](const std::string& code, int status) {
        g_limiter.record(sidKey, WINDOW);
        g_limiter.record(ipKey, WINDOW);
        return keep(bad(code, status, pr));
      };
      auto t = db().one("SELECT id,table_number,qr_key,pin FROM tables WHERE upper(table_number)=upper($1) AND status='active'", {normalizeTable(*table)});
      if (t.isNull()) return cb(fail("table_not_found", 404));
      if (k) {
        if (!constantTimeEquals(*k, t["qr_key"].asString())) return cb(fail("invalid_qr_key", 403));
      } else if (pin) {
        if (!constantTimeEquals(*pin, t["pin"].asString())) return cb(fail("invalid_pin", 403));
      } else if (requireKey()) {
        Json::Value e(Json::objectValue);
        e["pinRequired"] = true;
        return cb(keep(bad("pin_required", 403, e)));
      }
      tableId = t["id"].asInt64();
      tableNumber = t["table_number"].asString();
      try { ba::timingStarted(sid, tableId); } catch (const std::exception&) {}  // selection-time KPI
    } else if (prev && prev->tableId) {
      tableId = prev->tableId;
      tableNumber = prev->tableNumber;
    }
    Json::Value out(Json::objectValue);
    out["table"] = tableJson(tableId, tableNumber);
    out["pinRequired"] = requireKey();
    auto res = json(out);
    setCookie(res, "tsess", signGuest({sid, tableId, tableNumber}), GUEST_AGE);
    cb(res);
  }, {Post});
}

}  // namespace hb

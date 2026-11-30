#include "http.hpp"

#include "app.hpp"
#include "crypto.hpp"
#include "origin.hpp"
#include "util.hpp"

namespace hb {

Res json(const Json::Value& body, int status) {
  auto r = drogon::HttpResponse::newHttpResponse();
  r->setStatusCode(static_cast<drogon::HttpStatusCode>(status));
  r->setContentTypeString("application/json; charset=utf-8");
  r->setBody(toJson(body));
  r->addHeader("Cache-Control", "no-store");
  return r;
}

Res bad(const std::string& code, int status, const Json::Value& extra) {
  Json::Value b(Json::objectValue);
  b["error"] = code;
  if (extra.isObject()) for (auto& k : extra.getMemberNames()) b[k] = extra[k];
  return json(b, status);
}

Res validationFailed(const std::vector<std::string>& details) {
  Json::Value d(Json::arrayValue);
  for (auto& s : details) d.append(s);
  Json::Value extra(Json::objectValue);
  extra["details"] = d;
  return bad("validation_failed", 422, extra);
}

Res text(const std::string& body, int status, const std::string& contentType) {
  auto r = drogon::HttpResponse::newHttpResponse();
  r->setStatusCode(static_cast<drogon::HttpStatusCode>(status));
  r->setContentTypeString(contentType);
  r->setBody(body);
  return r;
}

std::optional<Json::Value> body(const Req& req) { return parseJson(req->getBody()); }

std::string query(const Req& req, const std::string& key) { return req->getParameter(key); }
bool hasQuery(const Req& req, const std::string& key) { return req->getParameters().count(key) > 0; }

void setCookie(const Res& res, const std::string& name, const std::string& value, int maxAge) {
  drogon::Cookie c(name, value);
  c.setHttpOnly(true);
  c.setPath("/");
  c.setSameSite(drogon::Cookie::SameSite::kLax);
  c.setSecure(env("COOKIE_SECURE") == "true");
  c.setMaxAge(maxAge);
  if (maxAge == 0) c.setExpiresDate(trantor::Date(0));
  res->addCookie(c);
}

Json::Value AuthUser::json() const {
  Json::Value u(Json::objectValue);
  u["id"] = Json::Int64(id);
  u["name"] = name;
  u["email"] = email;
  u["role"] = role;
  return u;
}

std::string signAuth(const AuthUser& u, long long tokenVersion) {
  auto p = u.json();
  p["tv"] = Json::Int64(tokenVersion);
  return jwtSign(p, authSecret(), 7 * 86400);
}

std::string signGuest(const Guest& g) {
  Json::Value p(Json::objectValue);
  p["sid"] = g.sid;
  p["tableId"] = g.tableId ? Json::Value(Json::Int64(*g.tableId)) : Json::Value();
  p["tableNumber"] = g.tableNumber ? Json::Value(*g.tableNumber) : Json::Value();
  return jwtSign(p, tableSecret(), 12 * 3600);
}

std::optional<AuthUser> getUser(const Req& req) {
  const auto& t = req->getCookie("auth");
  if (t.empty()) return std::nullopt;
  auto p = jwtVerify(t, authSecret());
  if (!p || !(*p)["id"].isNumeric()) return std::nullopt;
  long long id = (*p)["id"].asInt64();
  // Sessions of locked or deleted accounts stop working immediately.
  auto row = db().one("SELECT is_active, role, token_version FROM users WHERE id=$1", {id});
  if (row.isNull() || !row["is_active"].asBool()) return std::nullopt;
  long long tv = (*p)["tv"].isNumeric() ? (*p)["tv"].asInt64() : 0;
  if (row["token_version"].asInt64() != tv) return std::nullopt;
  return AuthUser{id, (*p)["name"].asString(), (*p)["email"].asString(), row["role"].asString()};
}

// Table identity comes only from this signed cookie, never from request bodies.
std::optional<Guest> getGuest(const Req& req) {
  const auto& t = req->getCookie("tsess");
  if (t.empty()) return std::nullopt;
  auto p = jwtVerify(t, tableSecret());
  if (!p || !(*p)["sid"].isString()) return std::nullopt;
  Guest g;
  g.sid = (*p)["sid"].asString();
  if ((*p)["tableId"].isNumeric()) {
    g.tableId = (*p)["tableId"].asInt64();
    if (db().one("SELECT 1 AS ok FROM tables WHERE id=$1 AND status='active'", {*g.tableId}).isNull()) return std::nullopt;
  }
  if ((*p)["tableNumber"].isString()) g.tableNumber = (*p)["tableNumber"].asString();
  return g;
}

std::optional<AuthUser> requireRole(const Req& req, std::initializer_list<const char*> roles, Res& err) {
  auto u = getUser(req);
  if (!u) { err = bad("unauthorized", 401); return std::nullopt; }
  for (auto r : roles) if (u->role == r) return u;
  err = bad("forbidden", 403);
  return std::nullopt;
}

std::string clientIp(const Req& req) {
  auto xf = req->getHeader("x-forwarded-for");
  if (!xf.empty()) return trim(split(xf, ',')[0]);
  auto xr = req->getHeader("x-real-ip");
  return xr.empty() ? "local" : xr;
}

OriginResult qrOriginInfo(const Req& req) {
  OriginInput in;
  in.appUrl = env("APP_URL");
  in.host = req->getHeader("x-forwarded-host");
  if (in.host.empty()) in.host = req->getHeader("host");
  in.proto = req->getHeader("x-forwarded-proto");
  in.inDocker = inDocker();
  in.serverPort = config().port;
  if (in.appUrl.empty() && isLoopbackHost(in.host) && !in.inDocker) in.ifs = listInterfaces();
  return chooseOrigin(in);
}

std::string qrOrigin(const Req& req) { return qrOriginInfo(req).origin; }

void addOriginMeta(Json::Value& out, const OriginResult& o) {
  out["origin"] = o.origin;
  out["originSource"] = o.source;
  out["originWarning"] = o.warning;
}

}  // namespace hb

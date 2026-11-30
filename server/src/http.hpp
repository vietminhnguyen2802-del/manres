// HTTP helpers shared by the route handlers: JSON responses, body parsing, cookies, auth.
#pragma once
#include <drogon/drogon.h>
#include <json/json.h>

#include <optional>
#include <string>
#include <vector>

#include "origin.hpp"
#include "validate.hpp"

namespace hb {

using Req = drogon::HttpRequestPtr;
using Res = drogon::HttpResponsePtr;
using Cb = std::function<void(const Res&)>;

Res json(const Json::Value& body, int status = 200);
Res bad(const std::string& code, int status = 400, const Json::Value& extra = Json::Value());
Res validationFailed(const std::vector<std::string>& details);
Res text(const std::string& body, int status, const std::string& contentType = "text/plain; charset=utf-8");

// Parsed JSON body or nullopt (invalid/empty JSON).
std::optional<Json::Value> body(const Req& req);
std::string query(const Req& req, const std::string& key);  // "" when absent
bool hasQuery(const Req& req, const std::string& key);

// Cookies
void setCookie(const Res& res, const std::string& name, const std::string& value, int maxAge);

// Auth
struct AuthUser { long long id = 0; std::string name, email, role; Json::Value json() const; bool staff() const { return role == "staff" || role == "admin"; } };
struct Guest { std::string sid; std::optional<long long> tableId; std::optional<std::string> tableNumber; };

std::string signAuth(const AuthUser& u, long long tokenVersion = 0);
std::string signGuest(const Guest& g);
std::optional<AuthUser> getUser(const Req& req);
std::optional<Guest> getGuest(const Req& req);
// Returns the user or sets err to a 401/403 response.
std::optional<AuthUser> requireRole(const Req& req, std::initializer_list<const char*> roles, Res& err);

std::string clientIp(const Req& req);
// Origin for QR links: APP_URL, else the request's host, else the LAN IPv4 when admin is opened via localhost.
OriginResult qrOriginInfo(const Req& req);
std::string qrOrigin(const Req& req);
// Adds origin, originSource and originWarning to a QR response.
void addOriginMeta(Json::Value& out, const OriginResult& o);

}  // namespace hb

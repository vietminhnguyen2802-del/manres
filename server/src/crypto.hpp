// HMAC/JWT (HS256), bcrypt and constant-time compare.
#pragma once
#include <json/json.h>

#include <optional>
#include <string>
#include <string_view>

namespace hb {

std::string base64(std::string_view data);
std::string base64Url(std::string_view data);
std::optional<std::string> base64UrlDecode(std::string_view s);
std::string hmacSha256(std::string_view key, std::string_view data);
bool constantTimeEquals(std::string_view a, std::string_view b);

// HS256 JWT with an "exp" claim (seconds), compatible with the jose tokens of the TS version.
std::string jwtSign(const Json::Value& payload, std::string_view secret, int64_t ttlSeconds);
std::optional<Json::Value> jwtVerify(std::string_view token, std::string_view secret);

// bcrypt ($2b$), verifies $2a$/$2b$/$2y$ hashes made by bcryptjs.
std::string bcryptHash(std::string_view password, int cost = 10);
bool bcryptVerify(std::string_view password, const std::string& hash);

}  // namespace hb

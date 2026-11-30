#include "crypto.hpp"

#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/rand.h>

#include <cstring>

#include "util.hpp"

extern "C" {
#include "crypt_blowfish.h"
}

namespace hb {

std::string base64(std::string_view data) {
  static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string out;
  size_t i = 0;
  while (i + 2 < data.size()) {
    uint32_t n = (static_cast<unsigned char>(data[i]) << 16) | (static_cast<unsigned char>(data[i + 1]) << 8) | static_cast<unsigned char>(data[i + 2]);
    out += t[(n >> 18) & 63]; out += t[(n >> 12) & 63]; out += t[(n >> 6) & 63]; out += t[n & 63];
    i += 3;
  }
  if (i + 1 == data.size()) {
    uint32_t n = static_cast<unsigned char>(data[i]) << 16;
    out += t[(n >> 18) & 63]; out += t[(n >> 12) & 63]; out += "==";
  } else if (i + 2 == data.size()) {
    uint32_t n = (static_cast<unsigned char>(data[i]) << 16) | (static_cast<unsigned char>(data[i + 1]) << 8);
    out += t[(n >> 18) & 63]; out += t[(n >> 12) & 63]; out += t[(n >> 6) & 63]; out += '=';
  }
  return out;
}

std::string base64Url(std::string_view data) {
  auto s = base64(data);
  for (auto& c : s) c = c == '+' ? '-' : c == '/' ? '_' : c;
  while (!s.empty() && s.back() == '=') s.pop_back();
  return s;
}

std::optional<std::string> base64UrlDecode(std::string_view s) {
  auto val = [](char c) -> int {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '-' || c == '+') return 62;
    if (c == '_' || c == '/') return 63;
    return -1;
  };
  std::string out;
  uint32_t buf = 0;
  int bits = 0;
  for (char c : s) {
    if (c == '=') break;
    int v = val(c);
    if (v < 0) return std::nullopt;
    buf = (buf << 6) | static_cast<uint32_t>(v);
    bits += 6;
    if (bits >= 8) { bits -= 8; out += static_cast<char>((buf >> bits) & 0xff); }
  }
  return out;
}

std::string hmacSha256(std::string_view key, std::string_view data) {
  unsigned char md[EVP_MAX_MD_SIZE];
  unsigned int len = 0;
  HMAC(EVP_sha256(), key.data(), static_cast<int>(key.size()), reinterpret_cast<const unsigned char*>(data.data()), data.size(), md, &len);
  return std::string(reinterpret_cast<char*>(md), len);
}

bool constantTimeEquals(std::string_view a, std::string_view b) {
  if (a.size() != b.size()) return false;
  return CRYPTO_memcmp(a.data(), b.data(), a.size()) == 0;
}

std::string jwtSign(const Json::Value& payload, std::string_view secret, int64_t ttlSeconds) {
  Json::Value p = payload;
  p["exp"] = Json::Int64(nowMs() / 1000 + ttlSeconds);
  auto head = base64Url(R"({"alg":"HS256"})");
  auto body = base64Url(toJson(p));
  auto sig = base64Url(hmacSha256(secret, head + "." + body));
  return head + "." + body + "." + sig;
}

std::optional<Json::Value> jwtVerify(std::string_view token, std::string_view secret) {
  auto parts = split(token, '.');
  if (parts.size() != 3) return std::nullopt;
  auto head = base64UrlDecode(parts[0]);
  if (!head) return std::nullopt;
  auto h = parseJson(*head);
  if (!h || !h->isObject() || (*h)["alg"].asString() != "HS256") return std::nullopt;
  auto expected = base64Url(hmacSha256(secret, parts[0] + "." + parts[1]));
  if (!constantTimeEquals(expected, parts[2])) return std::nullopt;
  auto body = base64UrlDecode(parts[1]);
  if (!body) return std::nullopt;
  auto p = parseJson(*body);
  if (!p || !p->isObject()) return std::nullopt;
  if (p->isMember("exp") && (*p)["exp"].isNumeric() && (*p)["exp"].asInt64() <= nowMs() / 1000) return std::nullopt;
  return p;
}

std::string bcryptHash(std::string_view password, int cost) {
  unsigned char rnd[16];
  RAND_bytes(rnd, sizeof rnd);
  char setting[64];
  if (!_crypt_gensalt_blowfish_rn("$2b$", static_cast<unsigned long>(cost), reinterpret_cast<const char*>(rnd), sizeof rnd, setting, sizeof setting)) return "";
  char out[64];
  std::string pw(password);
  if (!_crypt_blowfish_rn(pw.c_str(), setting, out, sizeof out)) return "";
  return out;
}

bool bcryptVerify(std::string_view password, const std::string& hash) {
  if (hash.size() < 60) return false;
  char out[64];
  std::string pw(password);
  if (!_crypt_blowfish_rn(pw.c_str(), hash.c_str(), out, sizeof out)) return false;
  return constantTimeEquals(out, hash);
}

}  // namespace hb

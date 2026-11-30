// Mia, the dining assistant (port of src/lib/chat/*): demo provider, tools and the Claude provider.
// No DB access here: the controller passes data and side effects in through Hooks, so this module is unit-testable.
//
// Controller usage (POST /api/chat), mirroring src/lib/chat/index.ts:
//   1. insert the user message, load the session history (role, content, meta) ordered by id
//   2. mia::Input in{lang, message, history, guest, hooks, hours, address}; auto r = mia::reply(in);
//   3. insert the assistant row with content=r.text, meta=r.meta and return {sessionId, provider: mia::providerName(), message}
// POST /api/chat/confirm stays in the controller (re-validates and re-prices the stored payload).
#pragma once
#include <json/json.h>

#include <functional>
#include <optional>
#include <string>
#include <vector>

#include "../recommend.hpp"

namespace hb::mia {

// One menu row as loadMenu() returns it (products JOIN categories). json() is the card object the chat UI renders.
struct Product {
  long long id = 0;
  std::string slug, name, name_en, description, ingredients, category, group_key, kind, protein, image_url;
  long long price = 0;
  int spicy_level = 0, popularity = 0;
  bool is_vegetarian = false, is_available = true, is_best_seller = false;
  std::optional<int> serves;
  Json::Value json() const;
  Prod prod() const;
  static Product fromJson(const Json::Value& row);  // accepts a DB row (ints, bools, nulls)
};

struct Guest {
  std::string sid;                         // guest session id (cookie)
  std::optional<long long> tableId;        // empty when no table session
  std::optional<std::string> tableNumber;  // "T05"
};

struct QuoteLine { long long productId = 0; int quantity = 0; };
struct QuoteResult {
  std::string error;                  // non-empty when a product is missing/unavailable
  std::optional<long long> productId;  // offending product
  Json::Value lines = Json::Value(Json::arrayValue);  // [{productId, name, quantity, unitPrice}]
  long long subtotal = 0, discount = 0, total = 0;
  bool voucherError = false;          // voucher given but not applicable
};

struct Hooks {
  std::function<std::vector<Product>()> loadMenu;  // every product, ORDER BY popularity DESC, id
  std::function<Json::Value()> promotions;         // active rows: [{name,name_en,description,code,discount_type,discount_value,min_order}]
  std::function<QuoteResult(const std::vector<QuoteLine>&, const std::optional<std::string>& voucher)> quote;  // server prices
  std::function<std::string(const std::string& actionType, const Json::Value& payload)> createPending;  // returns "ACT-…"
  std::function<Json::Value()> ownOrders;  // this guest session + table, not cancelled, newest first, each with items[{name,quantity,unit_price}]
  std::function<Json::Value(const std::string& orderId)> orderStatus;  // {id,status,total,created_at} of own order, or null
};

struct Turn { std::string role, content; Json::Value meta; };  // meta: object, JSON string or null

struct Input {
  std::string lang = "vi";     // UI language from the request ("vi" | "en")
  std::string message;         // trimmed user text
  std::vector<Turn> history;   // whole session, ending with this user message
  Guest guest;
  Hooks hooks;
  std::string hours = "10:00 – 23:00", address;  // site info for opening-hours/address answers
};

struct Reply {
  std::string text;
  Json::Value meta = Json::Value(Json::objectValue);  // {cards?, plan?, budget?, pending?, quick?, state?} as ChatWidget reads it
};

std::string providerName();  // "anthropic" when ANTHROPIC_API_KEY is set, else "demo"
Reply reply(const Input& in);  // never throws: on provider failure returns an apology and empty meta
Reply demoReply(const Input& in);

// ---- tools (both providers) ----
extern const std::vector<std::string> kRequestTypes;  // grill_replacement, charcoal, utensils, water, staff, bill
Label requestLabel(const std::string& type);
Json::Value planView(const Plan& p);  // {label,total,budget,remaining,items[{productId,name,name_en,price,image_url,quantity,reason}]}

struct Ctx {
  const Input& in;
  Json::Value& out;  // reply meta being built
  const std::vector<Product>& menu() const;  // loaded once per reply
  mutable std::optional<std::vector<Product>> cache = std::nullopt;
};
// Runs a tool by name (Claude tool names). Unknown name: {"error":"unknown_tool"} and *unknown=true.
Json::Value runTool(Ctx& c, const std::string& name, const Json::Value& args, bool* unknown = nullptr);

// ---- Claude provider ----
// Transport: POSTs a Messages API body, returns the parsed response; throws std::runtime_error on failure.
using Transport = std::function<Json::Value(const Json::Value& body)>;
std::string anthropicModel();         // ANTHROPIC_MODEL or "claude-opus-5-5"
Transport httpTransport();            // ANTHROPIC_BASE_URL (default https://api.anthropic.com) + ANTHROPIC_API_KEY
std::string anthropicReply(Ctx& c, const Transport& t);  // tool loop, at most 6 steps

}  // namespace hb::mia

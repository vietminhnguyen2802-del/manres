// Server-side pricing, ordering and table service requests (DB-backed business logic).
#pragma once
#include <json/json.h>

#include <optional>
#include <string>
#include <vector>

#include "http.hpp"
#include "pricing.hpp"

namespace hb {

struct CartLine { long long productId = 0; int quantity = 0; std::optional<std::string> note; };

struct Quote {
  std::string error;  // empty on success
  std::optional<long long> productId;
  Json::Value lines = Json::Value(Json::arrayValue);
  Totals totals;
  std::optional<std::string> voucher, appliedPromo, voucherError;
  Json::Value json() const;  // {lines, totals, voucher, appliedPromo[, voucherError]}
};

// Reads prices from the DB only; unavailable items are rejected.
Quote quote(const std::vector<CartLine>& lines, const std::optional<std::string>& voucher = std::nullopt);

struct PlaceArgs {
  std::vector<CartLine> lines;
  std::optional<std::string> voucher;
  std::string sid;
  std::optional<long long> tableId, customerId;
  std::string orderType = "dine_in";
  int guests = 1;
  std::optional<std::string> notes, name, phone;
};
struct Placed { std::string error; std::optional<long long> productId; std::string id; Totals totals; };
Placed placeOrder(const PlaceArgs& a);
Json::Value orderWithItems(const std::string& id);  // null when missing

// Creates a request unless an active one for the same table+type exists (also enforced by a DB unique index).
struct SrResult { std::string error; Json::Value request, existing; };
SrResult createServiceRequest(long long tableId, const std::string& tableNumber, const std::string& sid, const std::string& type);

}  // namespace hb

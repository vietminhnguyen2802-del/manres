#include "pricing.hpp"

#include <algorithm>
#include <cmath>

#include "util.hpp"

namespace hb {

Json::Value Totals::json() const {
  Json::Value v(Json::objectValue);
  v["subtotal"] = Json::Int64(subtotal);
  v["discount"] = Json::Int64(discount);
  v["serviceCharge"] = Json::Int64(serviceCharge);
  v["tax"] = Json::Int64(tax);
  v["total"] = Json::Int64(total);
  return v;
}

static double envNum(const char* k, double def) {
  auto s = env(k);
  if (s.empty()) return def;
  try { return std::stod(s); } catch (...) { return def; }
}
double servicePct() { return envNum("SERVICE_CHARGE_PCT", 5); }
double vatPct() { return envNum("VAT_PCT", 8); }

long long roundHalfUp(double v) { return static_cast<long long>(std::floor(v + 0.5)); }

Totals computeTotals(long long subtotal, long long discount) { return computeTotals(subtotal, discount, servicePct(), vatPct()); }

Totals computeTotals(long long subtotal, long long discount, double sPct, double vPct) {
  Totals t;
  t.subtotal = subtotal;
  t.discount = std::min(std::max(0LL, discount), subtotal);
  long long net = subtotal - t.discount;
  t.serviceCharge = roundHalfUp(static_cast<double>(net) * sPct / 100.0);
  t.tax = roundHalfUp(static_cast<double>(net + t.serviceCharge) * vPct / 100.0);
  t.total = net + t.serviceCharge + t.tax;
  return t;
}

long long promoDiscount(const std::string& type, long long value, long long minOrder, long long subtotal) {
  if (subtotal < minOrder) return 0;
  long long v = type == "percent" ? roundHalfUp(static_cast<double>(subtotal) * static_cast<double>(value) / 100.0) : value;
  return std::min(v, subtotal);
}

}  // namespace hb

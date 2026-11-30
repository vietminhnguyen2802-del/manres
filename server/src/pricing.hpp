// Totals in whole VND: service charge and VAT apply on the discounted amount.
#pragma once
#include <json/json.h>

#include <string>

namespace hb {

struct Totals {
  long long subtotal = 0, discount = 0, serviceCharge = 0, tax = 0, total = 0;
  Json::Value json() const;
};

double servicePct();  // SERVICE_CHARGE_PCT, default 5
double vatPct();      // VAT_PCT, default 8
long long roundHalfUp(double v);  // Math.round semantics
Totals computeTotals(long long subtotal, long long discount = 0);
Totals computeTotals(long long subtotal, long long discount, double servicePct, double vatPct);
// Promotion row: discount_type ("percent"|"fixed"), discount_value, min_order.
long long promoDiscount(const std::string& type, long long value, long long minOrder, long long subtotal);

}  // namespace hb

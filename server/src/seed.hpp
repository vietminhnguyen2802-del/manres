// DEMO SEED DATA — every name, price and account is configurable sample data, not real business data.
#pragma once
#include "db.hpp"

namespace hb {

void seedIfEmpty(Database& d);
// Same images rule as the TS seed: real photo when public/images/products/<slug>.jpg exists.
std::string seedImage(const std::string& slug);

}  // namespace hb

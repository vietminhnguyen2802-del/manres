// AI Business Analyst DB layer: idempotent migration, loading catalog/orders/timings, demo data, proposals, KPI test runs.
#pragma once
#include <json/json.h>

#include <optional>
#include <string>
#include <vector>

#include "ba.hpp"
#include "db.hpp"

namespace hb::ba {

// Adds the BA columns to databases created before the feature (SQLite and PostgreSQL), then marks seed orders as demo.
void migrateBa(Database& d);

Catalog loadCatalog();
// Non-cancelled orders created in [range.startIso, range.endIso); dataMode real | demo | all.
std::vector<Order> loadOrders(const Range& r, const std::string& dataMode);
std::vector<Timing> loadTimings(const Range& r, const std::string& dataMode);

// unit_cost to snapshot into order_items: the current cost, but never a demo cost on a real order.
std::optional<long long> snapshotCost(const Catalog& c, long long productId, bool demoOrder);

// Table session opened (QR/PIN): first row per guest session. First order: ordered_at, seconds, used_mia.
void timingStarted(const std::string& sid, std::optional<long long> tableId);
void timingOrdered(const std::string& sid);

// POST /api/admin/ba/demo-data actions; each returns {ok:true, counts:{…}}.
Json::Value demoGenerate(int days, int ordersPerDay);
Json::Value demoFillCosts(std::optional<double> ratio);
Json::Value demoClear();

// Saves generated proposals as pending (replacing pending ones with the same type+target) and returns them as API objects.
Json::Value storeProposals(const std::vector<Json::Value>& generated);
Json::Value proposalOut(const Json::Value& row);  // DB row -> API object
Json::Value listProposals(const std::string& status);  // "" = all

// Runs the pricing and budget KPI tests and stores two kpi_test_runs rows.
Json::Value runKpiTests();
TestRun lastTestRun();

}  // namespace hb::ba

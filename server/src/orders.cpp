#include "orders.hpp"

#include <map>

#include "app.hpp"
#include "ba_data.hpp"
#include "events.hpp"
#include "util.hpp"

namespace hb {

Json::Value Quote::json() const {
  Json::Value v(Json::objectValue);
  v["lines"] = lines;
  v["totals"] = totals.json();
  v["voucher"] = voucher ? Json::Value(*voucher) : Json::Value();
  v["appliedPromo"] = appliedPromo ? Json::Value(*appliedPromo) : Json::Value();
  if (voucherError) v["voucherError"] = *voucherError;
  return v;
}

Quote quote(const std::vector<CartLine>& in, const std::optional<std::string>& voucher) {
  Quote q;
  if (in.empty()) { q.error = "empty_cart"; return q; }
  // Merge repeated products (insertion order kept, later notes win).
  std::vector<CartLine> merged;
  for (auto& l : in) {
    auto it = std::find_if(merged.begin(), merged.end(), [&](auto& m) { return m.productId == l.productId; });
    if (it == merged.end()) merged.push_back(l);
    else { it->quantity += l.quantity; if (l.note) it->note = l.note; }
  }
  std::vector<int64_t> ids;
  for (auto& l : merged) ids.push_back(l.productId);
  Params ps;
  auto in_ = Database::inList(ids, ps);
  auto rows = db().query("SELECT p.id,p.name,p.name_en,p.price,p.is_available,p.image_url,c.group_key FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id IN " + in_, ps);
  long long subtotal = 0;
  for (auto& l : merged) {
    const Json::Value* p = nullptr;
    for (auto& r : rows) if (r["id"].asInt64() == l.productId) { p = &r; break; }
    if (!p) { q.error = "product_not_found"; q.productId = l.productId; return q; }
    if (!(*p)["is_available"].asBool()) { q.error = "product_unavailable"; q.productId = l.productId; return q; }
    if (l.quantity > 99) { q.error = "quantity_too_large"; q.productId = l.productId; return q; }
    long long price = (*p)["price"].asInt64();
    Json::Value o(Json::objectValue);
    o["productId"] = (*p)["id"]; o["name"] = (*p)["name"]; o["nameEn"] = (*p)["name_en"]; o["image"] = (*p)["image_url"]; o["group"] = (*p)["group_key"];
    o["quantity"] = l.quantity; o["unitPrice"] = Json::Int64(price); o["lineTotal"] = Json::Int64(price * l.quantity); o["note"] = l.note.value_or("");
    q.lines.append(o);
    subtotal += price * l.quantity;
  }
  auto today = utcDate();
  auto promos = db().query("SELECT * FROM promotions WHERE is_active AND start_date<=$1 AND end_date>=$1 AND (max_uses IS NULL OR used_count<max_uses) ORDER BY id", {today});
  long long best = 0;
  std::optional<std::string> bestName;
  for (auto& p : promos) {
    if (!p["code"].isNull()) continue;
    long long d = promoDiscount(p["discount_type"].asString(), p["discount_value"].asInt64(), p["min_order"].asInt64(), subtotal);
    if (d > best) { best = d; bestName = p["name"].asString(); }
  }
  if (voucher && !voucher->empty()) {
    auto want = upper(trim(*voucher));
    const Json::Value* v = nullptr;
    for (auto& p : promos) if (p["code"].isString() && upper(p["code"].asString()) == want) { v = &p; break; }
    if (!v) q.voucherError = "voucher_invalid";
    else if (subtotal < (*v)["min_order"].asInt64()) q.voucherError = "voucher_min_order";
    else {
      long long d = promoDiscount((*v)["discount_type"].asString(), (*v)["discount_value"].asInt64(), (*v)["min_order"].asInt64(), subtotal);
      // Vouchers do not stack with the automatic campaign: the larger discount wins.
      if (d >= best) { best = d; bestName = (*v)["name"].asString(); }
      q.voucher = (*v)["code"].asString();
    }
  }
  q.totals = computeTotals(subtotal, best);
  q.appliedPromo = bestName;
  return q;
}

Placed placeOrder(const PlaceArgs& a) {
  Placed out;
  auto qt = quote(a.lines, a.voucher);
  if (!qt.error.empty()) { out.error = qt.error; out.productId = qt.productId; return out; }
  if (qt.voucherError) { out.error = *qt.voucherError; return out; }
  out.id = genId("ORD");
  auto catalog = ba::loadCatalog();  // unit_cost snapshot so later cost edits do not rewrite history
  db().tx([&](Conn& c) {
    c.query("INSERT INTO orders(id,table_id,customer_id,session_id,order_type,number_of_guests,status,subtotal,discount,service_charge,tax,total,voucher_code,notes,customer_name,customer_phone) "
            "VALUES($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10,$11,$12,$13,$14,$15)",
            {out.id, a.tableId, a.customerId, a.sid, a.orderType, a.guests, qt.totals.subtotal, qt.totals.discount, qt.totals.serviceCharge, qt.totals.tax, qt.totals.total, qt.voucher, a.notes, a.name, a.phone});
    for (auto& l : qt.lines) {
      auto note = l["note"].asString();
      c.query("INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,note,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
              {out.id, l["productId"].asInt64(), l["name"].asString(), l["group"].asString(), l["quantity"].asInt(), l["unitPrice"].asInt64(), note.empty() ? Param() : Param(note),
               ba::snapshotCost(catalog, l["productId"].asInt64(), false)});
    }
    if (qt.voucher) c.query("UPDATE promotions SET used_count=used_count+1 WHERE upper(code)=upper($1)", {*qt.voucher});
  });
  out.totals = qt.totals;
  try { ba::timingOrdered(a.sid); } catch (const std::exception&) {}  // analytics only; never fails the order
  return out;
}

Json::Value orderWithItems(const std::string& id) {
  auto o = db().one("SELECT o.*, t.table_number FROM orders o LEFT JOIN tables t ON t.id=o.table_id WHERE o.id=$1", {id});
  if (o.isNull()) return o;
  Json::Value items(Json::arrayValue);
  for (auto& r : db().query("SELECT id,product_id,name,quantity,unit_price,note FROM order_items WHERE order_id=$1 ORDER BY id", {id})) items.append(r);
  o["items"] = items;
  return o;
}

SrResult createServiceRequest(long long tableId, const std::string& tableNumber, const std::string& sid, const std::string& type) {
  SrResult r;
  const std::string activeSql = "SELECT * FROM service_requests WHERE table_id=$1 AND request_type=$2 AND status IN ('new','assigned','in_progress')";
  auto active = db().one(activeSql, {tableId, type});
  if (!active.isNull()) { r.error = "duplicate_active_request"; r.existing = active; return r; }
  auto order = db().one("SELECT id FROM orders WHERE table_id=$1 AND session_id=$2 AND status NOT IN ('completed','cancelled') ORDER BY created_at DESC LIMIT 1", {tableId, sid});
  auto id = genId("SR");
  try {
    auto row = db().one("INSERT INTO service_requests(id,table_id,order_id,request_type) VALUES($1,$2,$3,$4) RETURNING *",
                        {id, tableId, order.isNull() ? Param() : Param(order["id"].asString()), type});
    row["table_number"] = tableNumber;
    publish("service.created", tableId, row);
    r.request = row;
    return r;
  } catch (const DbError& e) {
    if (!e.isUnique()) throw;
    r.error = "duplicate_active_request";
    r.existing = db().one(activeSql, {tableId, type});
    return r;
  }
}

}  // namespace hb

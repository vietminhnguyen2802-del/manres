// Orders, table service requests, staff stats and the SSE event stream.
#include "app.hpp"
#include "events.hpp"
#include "http.hpp"
#include "orders.hpp"
#include "routes.hpp"
#include "util.hpp"

using namespace drogon;

namespace hb {

bool parseLines(const Json::Value& b, std::vector<CartLine>& out, std::vector<std::string>& errs);

namespace {

const std::vector<std::string> FLOW = {"pending", "confirmed", "preparing", "serving", "completed"};
int flowIndex(const std::string& s) {
  auto it = std::find(FLOW.begin(), FLOW.end(), s);
  return it == FLOW.end() ? -1 : static_cast<int>(it - FLOW.begin());
}

Json::Value withItems(Rows rows) {
  Json::Value out(Json::arrayValue);
  if (!rows.empty()) {
    std::vector<std::string> ids;
    for (auto& r : rows) ids.push_back(r["id"].asString());
    Params ps;
    auto in = Database::inList(ids, ps);
    auto items = db().query("SELECT order_id,name,quantity,unit_price,note FROM order_items WHERE order_id IN " + in + " ORDER BY id", ps);
    for (auto& r : rows) {
      Json::Value list(Json::arrayValue);
      for (auto& i : items) if (i["order_id"].asString() == r["id"].asString()) list.append(i);
      r["items"] = list;
    }
  }
  for (auto& r : rows) out.append(r);
  return out;
}

}  // namespace

void registerOrderRoutes() {
  app().registerHandler("/api/orders", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    std::vector<std::string> errs;
    std::vector<CartLine> lines;
    Validator v(*b);
    auto voucher = v.str("voucher", {.max = 30, .nullable = true});
    auto orderType = v.present("orderType") ? v.oneOf("orderType", true, {"dine_in", "takeaway"}) : std::optional<std::string>("dine_in");
    auto guests = v.integer("guests", true, 1, 50);
    auto notes = v.str("notes", {.max = 500});
    auto name = v.str("name", {.max = 80});
    auto phone = v.str("phone", {.max = 20});
    bool linesOk = parseLines(*b, lines, errs);
    if (!v.ok() || !linesOk) { errs.insert(errs.end(), v.errors.begin(), v.errors.end()); return cb(validationFailed(errs)); }
    auto g = getGuest(req);
    if (!g) return cb(bad("no_table_session", 401));
    if (*orderType == "dine_in" && !g->tableId) return cb(bad("table_required", 400));
    if (*orderType == "takeaway" && !(name && !name->empty() && phone && !phone->empty())) return cb(bad("name_phone_required", 422));
    auto user = getUser(req);
    PlaceArgs a;
    a.lines = lines; a.voucher = voucher; a.sid = g->sid;
    a.tableId = *orderType == "dine_in" ? g->tableId : std::nullopt;
    if (user) a.customerId = user->id;
    a.orderType = *orderType; a.guests = static_cast<int>(*guests); a.notes = notes; a.name = name; a.phone = phone;
    auto r = placeOrder(a);
    if (!r.error.empty()) {
      Json::Value e(Json::objectValue);
      e["productId"] = r.productId ? Json::Value(Json::Int64(*r.productId)) : Json::Value();
      return cb(bad(r.error, 409, e));
    }
    Json::Value ev(Json::objectValue);
    ev["id"] = r.id;
    ev["tableNumber"] = g->tableNumber ? Json::Value(*g->tableNumber) : Json::Value();
    publish("order.created", g->tableId, ev);
    Json::Value out(Json::objectValue);
    out["id"] = r.id;
    out["status"] = "pending";
    out["totals"] = r.totals.json();
    cb(json(out, 201));
  }, {Post});

  // Customers see only orders placed by their own session; staff/admin may list all (?all=1&status=).
  app().registerHandler("/api/orders", [](const Req& req, Cb&& cb) {
    auto u = getUser(req);
    auto status = query(req, "status");
    Rows rows;
    if (u && u->staff() && query(req, "all") == "1") {
      Params ps;
      std::string where;
      if (!status.empty()) { ps.emplace_back(status); where = "WHERE o.status=$1 "; }
      rows = db().query("SELECT o.*, t.table_number FROM orders o LEFT JOIN tables t ON t.id=o.table_id " + where + "ORDER BY o.created_at DESC LIMIT 200", ps);
    } else {
      auto g = getGuest(req);
      Json::Value empty(Json::objectValue);
      empty["orders"] = Json::Value(Json::arrayValue);
      if (!g) return cb(json(empty));
      rows = db().query("SELECT o.*, t.table_number FROM orders o LEFT JOIN tables t ON t.id=o.table_id WHERE o.session_id=$1 ORDER BY o.created_at DESC", {g->sid});
    }
    Json::Value out(Json::objectValue);
    out["orders"] = withItems(std::move(rows));
    cb(json(out));
  }, {Get});

  // Same 404 for missing and foreign orders so ids cannot be probed.
  app().registerHandler("/api/orders/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    auto o = orderWithItems(id);
    if (o.isNull()) return cb(bad("not_found", 404));
    auto u = getUser(req);
    if (!(u && u->staff())) {
      auto g = getGuest(req);
      if (!g || o["session_id"].asString() != g->sid) return cb(bad("not_found", 404));
    }
    cb(json(o));
  }, {Get});

  app().registerHandler("/api/orders/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto status = v.oneOf("status", true, {"pending", "confirmed", "preparing", "serving", "completed", "cancelled"});
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto o = orderWithItems(id);
    if (o.isNull()) return cb(bad("not_found", 404));
    auto u = getUser(req);
    bool isStaff = u && u->staff();
    if (!isStaff) {
      auto g = getGuest(req);
      if (!g || o["session_id"].asString() != g->sid) return cb(bad("not_found", 404));
    }
    auto cur = o["status"].asString();
    if (!isStaff && !(*status == "cancelled" && cur == "pending")) return cb(bad("forbidden", 403));
    if (cur == "completed" || cur == "cancelled") return cb(bad("order_closed", 409));
    if (isStaff && *status != "cancelled" && flowIndex(*status) < flowIndex(cur)) return cb(bad("invalid_transition", 409));
    db().query("UPDATE orders SET status=$1, updated_at=now() WHERE id=$2", {*status, id});
    Json::Value ev(Json::objectValue);
    ev["id"] = id; ev["status"] = *status; ev["tableNumber"] = o["table_number"];
    publish("order.updated", o["table_id"].isNull() ? std::nullopt : std::optional<long long>(o["table_id"].asInt64()), ev);
    Json::Value out(Json::objectValue);
    out["id"] = id; out["status"] = *status;
    cb(json(out));
  }, {Patch});

  // Table comes only from the signed cookie. Staff/admin may list all with ?all=1.
  app().registerHandler("/api/service-requests", [](const Req& req, Cb&& cb) {
    auto u = getUser(req);
    Json::Value out(Json::objectValue), list(Json::arrayValue);
    if (u && u->staff() && query(req, "all") == "1") {
      for (auto& r : db().query("SELECT s.*, t.table_number, us.name AS staff_name FROM service_requests s JOIN tables t ON t.id=s.table_id LEFT JOIN users us ON us.id=s.assigned_staff_id "
                                "WHERE s.status IN ('new','assigned','in_progress') OR s.completed_at > " + db().ago(2, "hours") + " ORDER BY s.created_at DESC LIMIT 200"))
        list.append(r);
    } else {
      auto g = getGuest(req);
      if (g && g->tableId)
        for (auto& r : db().query("SELECT s.*, t.table_number FROM service_requests s JOIN tables t ON t.id=s.table_id WHERE s.table_id=$1 AND (s.status IN ('new','assigned','in_progress') OR s.completed_at > " +
                                      db().ago(30, "minutes") + ") ORDER BY s.created_at DESC", {*g->tableId}))
          list.append(r);
    }
    out["requests"] = list;
    cb(json(out));
  }, {Get});

  app().registerHandler("/api/service-requests", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto type = v.oneOf("type", true, {"grill_replacement", "charcoal", "utensils", "water", "staff", "bill"});
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto g = getGuest(req);
    if (!g || !g->tableId) return cb(bad("table_required", 401));
    auto r = createServiceRequest(*g->tableId, g->tableNumber.value_or(""), g->sid, *type);
    if (!r.error.empty()) {
      Json::Value e(Json::objectValue);
      e["request"] = r.existing;
      return cb(bad(r.error, 409, e));
    }
    cb(json(r.request, 201));
  }, {Post});

  app().registerHandler("/api/service-requests/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    struct Step { std::vector<std::string> from; std::string to; };
    static const std::map<std::string, Step> NEXT = {
        {"accept", {{"new"}, "assigned"}}, {"start", {{"new", "assigned"}, "in_progress"}},
        {"complete", {{"new", "assigned", "in_progress"}, "completed"}}, {"cancel", {{"new", "assigned", "in_progress"}, "cancelled"}}};
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto action = v.oneOf("action", true, {"accept", "start", "complete", "cancel"});
    auto eta = v.integer("eta_minutes", false, 0, 120);
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto r = db().one("SELECT s.*, t.table_number FROM service_requests s JOIN tables t ON t.id=s.table_id WHERE s.id=$1", {id});
    if (r.isNull()) return cb(bad("not_found", 404));
    auto u = getUser(req);
    bool staff = u && u->staff();
    if (!staff) {
      // A customer may only cancel an active request of their own table.
      auto g = getGuest(req);
      if (!g || !g->tableId || *g->tableId != r["table_id"].asInt64()) return cb(bad("not_found", 404));
      if (*action != "cancel") return cb(bad("forbidden", 403));
    }
    const auto& step = NEXT.at(*action);
    if (std::find(step.from.begin(), step.from.end(), r["status"].asString()) == step.from.end()) return cb(bad("invalid_transition", 409));
    Param etaP = staff && eta ? Param(*eta) : (r["eta_minutes"].isNull() ? Param() : Param(static_cast<long long>(r["eta_minutes"].asInt64())));
    Param staffP = staff ? Param(u->id) : Param();
    bool isAccept = step.to == "assigned" || step.to == "in_progress" || step.to == "completed";
    bool isClose = step.to == "completed" || step.to == "cancelled";
    std::string now = db().now();
    // Assign/accept only when staff acts; completion time on complete/cancel.
    auto row = db().one("UPDATE service_requests SET status=$1, eta_minutes=$2, assigned_staff_id=" + std::string(staff ? "COALESCE(assigned_staff_id,$4)" : "assigned_staff_id") +
                            ", accepted_at=" + std::string(staff && isAccept ? "COALESCE(accepted_at," + now + ")" : "accepted_at") +
                            ", completed_at=" + std::string(isClose ? now : "completed_at") + " WHERE id=$3 RETURNING *",
                        staff ? Params{step.to, etaP, id, staffP} : Params{step.to, etaP, id});
    row["table_number"] = r["table_number"];
    publish("service.updated", r["table_id"].asInt64(), row);
    cb(json(row));
  }, {Patch});

  app().registerHandler("/api/staff/stats", [](const Req& req, Cb&& cb) {
    Res err;
    if (!requireRole(req, {"staff", "admin"}, err)) return cb(err);
    std::string today = db().pg() ? "created_at::date = CURRENT_DATE" : "substr(created_at,1,10) = date('now')";
    std::string resp = db().pg() ? "COALESCE(round(avg(EXTRACT(EPOCH FROM (accepted_at - created_at))) FILTER (WHERE accepted_at IS NOT NULL AND created_at > " + db().ago(24, "hours") + "))::int, 0)"
                                 : "COALESCE(CAST(round(avg((julianday(accepted_at) - julianday(created_at)) * 86400) FILTER (WHERE accepted_at IS NOT NULL AND created_at > " + db().ago(24, "hours") + ")) AS INTEGER), 0)";
    auto o = db().one("SELECT count(*) FILTER (WHERE status NOT IN ('completed','cancelled')) AS active_orders, count(*) FILTER (WHERE status='pending') AS pending_orders, "
                      "count(*) FILTER (WHERE status='completed' AND " + today + ") AS completed_today FROM orders");
    auto s = db().one("SELECT count(*) FILTER (WHERE status='new') AS new_requests, count(*) FILTER (WHERE request_type='grill_replacement' AND status IN ('new','assigned','in_progress')) AS grill_requests, " +
                      resp + " AS avg_response_seconds FROM service_requests");
    for (auto& k : s.getMemberNames()) o[k] = s[k];
    cb(json(o));
  }, {Get});

  // Staff/admin receive all events; customers only events for their own table.
  app().registerHandler("/api/events", [](const Req& req, Cb&& cb) {
    auto u = getUser(req);
    bool staff = u && u->staff();
    std::optional<Guest> g;
    if (!staff) g = getGuest(req);
    if (!staff && !(g && g->tableId)) return cb(text("unauthorized", 401));
    std::optional<long long> tableId = staff ? std::nullopt : g->tableId;
    auto res = HttpResponse::newAsyncStreamResponse([staff, tableId](ResponseStreamPtr s) { subscribe(std::move(s), staff, tableId); }, true);
    res->setContentTypeString("text/event-stream");
    res->addHeader("Cache-Control", "no-cache, no-transform");
    res->addHeader("X-Accel-Buffering", "no");
    cb(res);
  }, {Get});
}

}  // namespace hb

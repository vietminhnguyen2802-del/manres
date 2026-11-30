// /api/chat (Mia) and /api/chat/confirm: DB access and side effects live here; the dialogue lives in mia/.
#include "app.hpp"
#include "http.hpp"
#include "mia/mia.hpp"
#include "orders.hpp"
#include "routes.hpp"
#include "util.hpp"

using namespace drogon;

namespace hb {
namespace {

// Address/hours shown by Mia; keep in sync with src/lib/site.ts (frontend).
const char* SITE_HOURS = "10:00 – 23:00";
const char* SITE_ADDRESS = "Số 1 Võ Văn Ngân, Phường Thủ Đức, TP.HCM";

std::string getOrCreateSession(const Guest& g) {
  auto s = db().one("SELECT id FROM chat_sessions WHERE guest_session_id=$1 ORDER BY created_at DESC LIMIT 1", {g.sid});
  if (!s.isNull()) return s["id"].asString();
  auto id = genId("CHAT");
  db().query("INSERT INTO chat_sessions(id,table_id,guest_session_id) VALUES($1,$2,$3)", {id, g.tableId, g.sid});
  return id;
}

Json::Value activePromotions() {
  Json::Value a(Json::arrayValue);
  for (auto& r : db().query("SELECT name,name_en,description,code,discount_type,discount_value,min_order FROM promotions WHERE is_active AND start_date<=$1 AND end_date>=$1 ORDER BY id", {utcDate()})) a.append(r);
  return a;
}

mia::Hooks hooksFor(const Guest& g, const std::string& sessionId) {
  mia::Hooks h;
  h.loadMenu = [] {
    std::vector<mia::Product> out;
    for (auto& r : db().query("SELECT p.id,p.slug,p.name,p.name_en,p.description,p.ingredients,p.price,p.kind,p.protein,p.spicy_level,p.is_vegetarian,p.is_available,p.is_best_seller,p.popularity,p.image_url,p.serves,"
                              "c.name AS category,c.group_key FROM products p JOIN categories c ON c.id=p.category_id ORDER BY p.popularity DESC, p.id"))
      out.push_back(mia::Product::fromJson(r));
    return out;
  };
  h.promotions = [] { return activePromotions(); };
  h.quote = [](const std::vector<mia::QuoteLine>& lines, const std::optional<std::string>& voucher) {
    std::vector<CartLine> cl;
    for (auto& l : lines) cl.push_back({l.productId, l.quantity, std::nullopt});
    auto q = quote(cl, voucher);
    mia::QuoteResult r;
    r.error = q.error;
    r.productId = q.productId;
    for (auto& l : q.lines) {
      Json::Value x(Json::objectValue);
      x["productId"] = l["productId"]; x["name"] = l["name"]; x["quantity"] = l["quantity"]; x["unitPrice"] = l["unitPrice"];
      r.lines.append(x);
    }
    r.subtotal = q.totals.subtotal; r.discount = q.totals.discount; r.total = q.totals.total;
    r.voucherError = q.voucherError.has_value();
    return r;
  };
  h.createPending = [sessionId](const std::string& type, const Json::Value& payload) {
    auto id = genId("ACT");
    db().query("INSERT INTO pending_actions(id,session_id,action_type,payload) VALUES($1,$2,$3,$4)", {id, sessionId, type, toJson(payload)});
    return id;
  };
  h.ownOrders = [g] {
    Json::Value a(Json::arrayValue);
    if (!g.tableId) return a;
    for (auto& o : db().query("SELECT id,status,subtotal,discount,service_charge,tax,total,created_at FROM orders WHERE session_id=$1 AND table_id=$2 AND status NOT IN ('cancelled') ORDER BY created_at DESC", {g.sid, *g.tableId})) {
      Json::Value items(Json::arrayValue);
      for (auto& i : db().query("SELECT name,quantity,unit_price FROM order_items WHERE order_id=$1", {o["id"].asString()})) items.append(i);
      o["items"] = items;
      a.append(o);
    }
    return a;
  };
  h.orderStatus = [g](const std::string& orderId) { return db().one("SELECT id,status,total,created_at FROM orders WHERE id=$1 AND session_id=$2", {orderId, g.sid}); };
  return h;
}

// Executes a confirmed action; every value is re-validated and re-priced on the server.
std::pair<int, Json::Value> executePending(const Guest& g, const std::string& sessionId, const std::string& actionId, bool confirm) {
  auto e = [](const std::string& code) { Json::Value v(Json::objectValue); v["error"] = code; return v; };
  auto a = db().one("SELECT * FROM pending_actions WHERE id=$1 AND session_id=$2", {actionId, sessionId});
  if (a.isNull()) return {404, e("not_found")};
  if (a["status"].asString() != "pending") return {409, e("already_resolved")};
  if (!confirm) {
    db().query("UPDATE pending_actions SET status='rejected' WHERE id=$1", {actionId});
    Json::Value r(Json::objectValue);
    r["status"] = "rejected";
    return {200, r};
  }
  Json::Value payload = a["payload"];
  if (payload.isString()) if (auto j = parseJson(payload.asString())) payload = *j;
  if (a["action_type"].asString() == "add_to_cart") {
    std::vector<CartLine> lines;
    for (auto& i : payload["items"]) {
      const auto& pid = i.isMember("productId") ? i["productId"] : i["product_id"];
      lines.push_back({pid.asInt64(), i["quantity"].asInt(), std::nullopt});
    }
    auto q = quote(lines);
    if (!q.error.empty()) {
      auto body = e(q.error);
      body["productId"] = q.productId ? Json::Value(Json::Int64(*q.productId)) : Json::Value();
      return {409, body};
    }
    db().query("UPDATE pending_actions SET status='confirmed' WHERE id=$1", {actionId});
    Json::Value r(Json::objectValue);
    r["status"] = "confirmed"; r["type"] = "add_to_cart"; r["items"] = payload["items"]; r["subtotal"] = Json::Int64(q.totals.subtotal);
    return {200, r};
  }
  if (!g.tableId) return {401, e("table_required")};
  auto sr = createServiceRequest(*g.tableId, g.tableNumber.value_or(""), g.sid, payload["request_type"].asString());
  if (!sr.error.empty()) {
    auto body = e(sr.error);
    body["request"] = sr.existing;
    return {409, body};
  }
  db().query("UPDATE pending_actions SET status='confirmed' WHERE id=$1", {actionId});
  Json::Value r(Json::objectValue);
  r["status"] = "confirmed"; r["type"] = "service_request"; r["request"] = sr.request;
  return {200, r};
}

}  // namespace

void registerChatRoutes() {
  app().registerHandler("/api/chat", [](const Req& req, Cb&& cb) {
    auto g = getGuest(req);
    Json::Value out(Json::objectValue), msgs(Json::arrayValue), pend(Json::objectValue);
    out["provider"] = mia::providerName();
    if (!g) { out["messages"] = msgs; return cb(json(out)); }
    auto s = db().one("SELECT id FROM chat_sessions WHERE guest_session_id=$1 ORDER BY created_at DESC LIMIT 1", {g->sid});
    if (!s.isNull()) {
      for (auto& m : db().query("SELECT m.id,m.role,m.content,m.meta,m.created_at FROM chat_messages m WHERE session_id=$1 ORDER BY id", {s["id"].asString()})) msgs.append(m);
      for (auto& p : db().query("SELECT id,status FROM pending_actions WHERE session_id=$1", {s["id"].asString()})) pend[p["id"].asString()] = p["status"];
    }
    out["messages"] = msgs;
    out["pendingStatus"] = pend;
    cb(json(out));
  }, {Get});

  app().registerHandler("/api/chat", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto message = v.str("message", {.required = true, .min = 1, .max = 1000});
    auto lang = v.present("lang") ? v.oneOf("lang", true, {"vi", "en"}) : std::optional<std::string>("vi");
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto g = getGuest(req);
    if (!g) return cb(bad("no_session", 401));
    auto text = trim(*message);
    auto sessionId = getOrCreateSession(*g);
    db().query("INSERT INTO chat_messages(session_id,role,content) VALUES($1,'user',$2)", {sessionId, text});
    mia::Input in;
    in.lang = *lang;
    in.message = text;
    for (auto& h : db().query("SELECT role,content,meta FROM chat_messages WHERE session_id=$1 ORDER BY id", {sessionId}))
      in.history.push_back({h["role"].asString(), h["content"].asString(), h["meta"]});
    in.guest = {g->sid, g->tableId, g->tableNumber};
    in.hooks = hooksFor(*g, sessionId);
    in.hours = SITE_HOURS;
    in.address = SITE_ADDRESS;
    auto r = mia::reply(in);
    auto m = db().one("INSERT INTO chat_messages(session_id,role,content,meta) VALUES($1,'assistant',$2,$3) RETURNING id,role,content,meta,created_at", {sessionId, r.text, toJson(r.meta)});
    Json::Value out(Json::objectValue);
    out["sessionId"] = sessionId;
    out["provider"] = mia::providerName();
    out["message"] = m;
    cb(json(out));
  }, {Post});

  // Clears the conversation (messages and unresolved pending actions).
  app().registerHandler("/api/chat", [](const Req& req, Cb&& cb) {
    auto g = getGuest(req);
    if (!g) return cb(bad("no_session", 401));
    db().query("DELETE FROM chat_sessions WHERE guest_session_id=$1", {g->sid});
    getOrCreateSession(*g);
    Json::Value out(Json::objectValue);
    out["ok"] = true;
    cb(json(out));
  }, {Delete});

  app().registerHandler("/api/chat/confirm", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto actionId = v.str("actionId", {.required = true, .max = 40});
    auto confirm = v.boolean("confirm", true);
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto g = getGuest(req);
    if (!g) return cb(bad("no_session", 401));
    auto [status, out] = executePending(*g, getOrCreateSession(*g), *actionId, *confirm);
    cb(json(out, status));
  }, {Post});
}

}  // namespace hb

// Claude provider (port of src/lib/chat/anthropic.ts): Messages API with server-side tool calling.
// Side-effect tools only create pending actions; the guest confirms them in the UI.
#include <drogon/HttpClient.h>
#include <trantor/net/EventLoopThread.h>

#include <mutex>
#include <stdexcept>

#include "../util.hpp"
#include "mia.hpp"

namespace hb::mia {
namespace {

const char* kSystem =
    "You are \"Mia – Your Dining Assistant\", a friendly, professional waiter for a Hotpot & BBQ restaurant. Reply in the customer's language (Vietnamese or English), briefly and warmly.\n"
    "Rules: never invent dishes or prices — only use data returned by tools. Use recommend_meal for any budget/meal suggestion and quote its totals exactly. Never claim an item was added or a request was sent: "
    "add_items_to_cart and create_service_request only propose an action that the customer confirms with a button. Do not recommend unavailable dishes. Only discuss the current customer's own table and orders. "
    "Politely decline topics unrelated to the restaurant. Prices in VND.";

Json::Value schema(const std::string& json) { return *parseJson(json); }

const Json::Value& toolDefs() {
  static const Json::Value defs = [] {
    const std::string prefs =
        R"({"type":"object","description":"Customer preferences","properties":{"mode":{"type":"string","enum":["hotpot","bbq","both"]},"noSpicy":{"type":"boolean"},"vegetarian":{"type":"boolean"},)"
        R"("excludeProteins":{"type":"array","items":{"type":"string","enum":["beef","pork","chicken","seafood"]}},"preferProteins":{"type":"array","items":{"type":"string","enum":["beef","pork","chicken","seafood"]}}}})";
    const std::string meal = R"({"type":"object","properties":{"people":{"type":"integer"},"budget":{"type":"integer"},"preferences":)" + prefs + R"(},"required":["people","budget"]})";
    const std::vector<std::tuple<const char*, const char*, std::string>> list = {
        {"get_menu", "Full menu with prices in VND and availability.", R"({"type":"object","properties":{}})"},
        {"get_available_products", "Only currently available products.", R"({"type":"object","properties":{}})"},
        {"get_product_details", "Details and ingredients of one product.", R"({"type":"object","properties":{"product_id":{"type":"integer"}},"required":["product_id"]})"},
        {"get_promotions", "Active promotions and vouchers.", R"({"type":"object","properties":{}})"},
        {"calculate_meal_budget", "Budget per person and feasibility.", meal},
        {"recommend_meal", "Budget-safe meal plans computed from real menu prices. Always use this for meal suggestions.", meal},
        {"add_items_to_cart", "Propose adding items to the cart. Does NOT add them: the customer must press Confirm in the UI.",
         R"({"type":"object","properties":{"items":{"type":"array","items":{"type":"object","properties":{"product_id":{"type":"integer"},"quantity":{"type":"integer"}},"required":["product_id","quantity"]}}},"required":["items"]})"},
        {"get_current_order", "Orders of the customer's own table.", R"({"type":"object","properties":{"table_id":{"type":"string"}}})"},
        {"create_service_request", "Propose a service request (grill_replacement, charcoal, utensils, water, staff, bill). Needs customer confirmation in the UI.",
         R"({"type":"object","properties":{"table_id":{"type":"string"},"request_type":{"type":"string","enum":["grill_replacement","charcoal","utensils","water","staff","bill"]}},"required":["request_type"]})"},
        {"get_order_status", "Status of one of the customer's own orders.", R"({"type":"object","properties":{"order_id":{"type":"string"}},"required":["order_id"]})"},
    };
    Json::Value a(Json::arrayValue);
    for (auto& [name, desc, sch] : list) {
      Json::Value t;
      t["name"] = name;
      t["description"] = desc;
      t["input_schema"] = schema(sch);
      a.append(t);
    }
    return a;
  }();
  return defs;
}

}  // namespace

std::string anthropicModel() {
  auto m = env("ANTHROPIC_MODEL");
  return m.empty() ? "claude-opus-5-5" : m;
}

std::string anthropicReply(Ctx& c, const Transport& transport) {
  const bool vi = c.in.lang == "vi";
  Json::Value messages(Json::arrayValue);
  const auto& h = c.in.history;
  for (size_t i = h.size() > 12 ? h.size() - 12 : 0; i < h.size(); ++i) {
    Json::Value m;
    m["role"] = h[i].role;
    m["content"] = h[i].content;
    messages.append(m);
  }
  for (int step = 0; step < 6; ++step) {
    Json::Value body;
    body["model"] = anthropicModel();
    body["max_tokens"] = 16000;
    body["output_config"]["effort"] = "low";
    body["betas"].append("server-side-fallback-2026-07-01");  // sent as the anthropic-beta header by the transport
    body["fallbacks"] = "default";
    // Stable prefix (tools + rules) is cached; per-request details go after the breakpoint.
    Json::Value sys(Json::arrayValue), s0, s1;
    s0["type"] = "text";
    s0["text"] = kSystem;
    s0["cache_control"]["type"] = "ephemeral";
    s1["type"] = "text";
    s1["text"] = "Table: " + c.in.guest.tableNumber.value_or("unknown") + ". UI language: " + c.in.lang + ".";
    sys.append(s0);
    sys.append(s1);
    body["system"] = sys;
    body["tools"] = toolDefs();
    body["messages"] = messages;

    const auto res = transport(body);
    const auto stop = res["stop_reason"].asString();
    if (stop == "refusal")
      return vi ? "Xin lỗi, mình không hỗ trợ được yêu cầu này. Mình có thể giúp bạn chọn món hoặc gọi nhân viên nhé." : "Sorry, I can't help with that. I can help you pick dishes or call staff.";
    if (stop != "tool_use") {
      std::vector<std::string> parts;
      for (auto& b : res["content"]) if (b["type"].asString() == "text") parts.push_back(b["text"].asString());
      auto out = trim(join(parts, "\n"));
      return out.empty() ? "…" : out;
    }
    Json::Value assistant;
    assistant["role"] = "assistant";
    assistant["content"] = res["content"];
    messages.append(assistant);
    Json::Value results(Json::arrayValue);
    for (auto& b : res["content"]) {
      if (b["type"].asString() != "tool_use") continue;
      Json::Value out;
      bool isError = false;
      try {
        bool unknown = false;
        out = runTool(c, b["name"].asString(), b["input"], &unknown);
        isError = unknown;
      } catch (const std::exception&) {
        out = Json::Value(Json::objectValue);
        out["error"] = "tool_failed";
        isError = true;
      }
      Json::Value r;
      r["type"] = "tool_result";
      r["tool_use_id"] = b["id"];
      r["content"] = toJson(out);
      if (isError) r["is_error"] = true;
      results.append(r);
    }
    Json::Value user;
    user["role"] = "user";
    user["content"] = results;
    messages.append(user);
  }
  return vi ? "Xin lỗi, mình cần thêm chút thời gian — bạn hỏi lại giúp mình nhé." : "Sorry, that took too long — please ask again.";
}

Transport httpTransport() {
  return [](const Json::Value& in) {
    // A dedicated loop so the blocking call never runs on (and deadlocks) a Drogon IO thread.
    static trantor::EventLoopThread loop("mia-anthropic");
    static std::once_flag started;
    std::call_once(started, [] { loop.run(); });
    const auto base = env("ANTHROPIC_BASE_URL", "https://api.anthropic.com");
    auto client = drogon::HttpClient::newHttpClient(base, loop.getLoop());
    Json::Value body = in;
    std::vector<std::string> betas;
    for (auto& b : body["betas"]) betas.push_back(b.asString());
    body.removeMember("betas");
    auto req = drogon::HttpRequest::newHttpRequest();
    req->setMethod(drogon::Post);
    req->setPath("/v1/messages");
    req->setContentTypeCode(drogon::CT_APPLICATION_JSON);
    req->addHeader("x-api-key", env("ANTHROPIC_API_KEY"));
    req->addHeader("anthropic-version", "2023-06-01");
    if (!betas.empty()) req->addHeader("anthropic-beta", join(betas, ","));
    req->setBody(toJson(body));
    auto [result, resp] = client->sendRequest(req, 120.0);
    if (result != drogon::ReqResult::Ok || !resp) throw std::runtime_error("anthropic: request failed");
    if (resp->statusCode() != drogon::k200OK) throw std::runtime_error("anthropic: HTTP " + std::to_string(static_cast<int>(resp->statusCode())));
    auto parsed = parseJson(std::string(resp->body()));
    if (!parsed) throw std::runtime_error("anthropic: bad JSON");
    return *parsed;
  };
}

}  // namespace hb::mia

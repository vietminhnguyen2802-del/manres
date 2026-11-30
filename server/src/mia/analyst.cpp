#include "analyst.hpp"

#include <algorithm>
#include <iostream>
#include <regex>
#include <tuple>

#include "../ba.hpp"
#include "../nlu.hpp"
#include "../text.hpp"
#include "../util.hpp"

namespace hb::analyst {
namespace {

using ba::pctVi;
using ba::vnd;

std::string money(const Json::Value& v) { return v.isNull() ? "—" : vnd(v.asInt64()); }
std::string pct(const Json::Value& v) { return v.isNull() ? "—" : pctVi(v.asDouble()); }
std::string num(const Json::Value& v) { return v.isNull() ? "—" : std::to_string(v.asInt64()); }

Json::Value row(std::initializer_list<std::string> xs) {
  Json::Value r(Json::arrayValue);
  for (auto& x : xs) r.append(x);
  return r;
}
Json::Value table(const std::string& title, std::initializer_list<std::string> cols) {
  Json::Value t(Json::objectValue), c(Json::arrayValue);
  t["title"] = title;
  for (auto& x : cols) c.append(x);
  t["columns"] = c;
  t["rows"] = Json::Value(Json::arrayValue);
  return t;
}

const char* impactVi(const std::string& s) { return s == "high" ? "cao" : s == "medium" ? "vừa" : "thấp"; }

// Folds a tool result into the reply data (tables for the UI; proposals and plans as-is).
void fold(Json::Value& data, const std::string& name, const Json::Value& r) {
  if (r.isMember("error")) return;
  auto& tables = data["tables"];
  if (name == "get_overview") {
    const auto& k = r["kpi"];
    auto t = table("Tổng quan " + r["range"]["label"].asString() + (r["usesDemo"].asBool() ? " (DEMO)" : ""), {"Chỉ số", "Giá trị"});
    t["rows"].append(row({"Doanh thu (chưa VAT)", money(k["revenue"])}));
    t["rows"].append(row({"Giá vốn", money(k["cogs"])}));
    t["rows"].append(row({"Lợi nhuận gộp", money(k["grossProfit"])}));
    t["rows"].append(row({"Biên lợi nhuận gộp", pct(k["grossMarginPct"])}));
    t["rows"].append(row({"Số đơn", num(k["orders"])}));
    t["rows"].append(row({"Giá trị đơn trung bình", money(k["avgOrderValue"])}));
    t["rows"].append(row({"Độ phủ giá vốn", pct(k["cogsCoveragePct"])}));
    tables.append(t);
  } else if (name == "get_item_profit") {
    auto t = table("Lãi theo món", {"Món", "SL", "Doanh thu", "Lãi gộp", "Biên"});
    for (auto& i : r["items"]) t["rows"].append(row({i["name"].asString(), num(i["qty"]), money(i["revenue"]), money(i["grossProfit"]), pct(i["marginPct"])}));
    tables.append(t);
  } else if (name == "get_combo_profit") {
    auto t = table("Lãi theo combo", {"Combo", "Giá", "Giá vốn", "Biên", "SL", "Doanh thu"});
    for (auto& i : r["combos"]) t["rows"].append(row({i["name"].asString(), money(i["price"]), money(i["unitCost"]), pct(i["marginPct"]), num(i["qty"]), money(i["revenue"])}));
    tables.append(t);
  } else if (name == "get_kpis") {
    auto t = table("KPI", {"KPI", "Giá trị", "Trạng thái", "Mục tiêu"});
    for (auto& k : r["kpis"]) {
      auto unit = k["unit"].asString();
      auto fmt = [&](const Json::Value& v) { return v.isNull() ? std::string("—") : unit == "%" ? pctVi(v.asDouble()) : unit == "VND" ? vnd(v.asInt64()) : std::to_string(v.asInt64()) + " giây"; };
      t["rows"].append(row({k["name"].asString(), fmt(k["value"]), k["status"].asString(), fmt(k["target"])}));
    }
    tables.append(t);
  } else if (name == "simulate_price_change") {
    auto t = table("Mô phỏng giá " + r["name"].asString(), {"", "Trước", "Sau", "Chênh lệch"});
    const auto &b = r["before"], &a = r["after"];
    t["rows"].append(row({"Giá bán", money(r["oldPrice"]), money(r["newPrice"]), vnd(r["newPrice"].asInt64() - r["oldPrice"].asInt64())}));
    t["rows"].append(row({"Doanh thu", money(b["revenue"]), money(a["revenue"]), money(r["delta"]["revenue"])}));
    t["rows"].append(row({"Giá vốn", money(b["cogs"]), money(a["cogs"]), vnd(0)}));
    t["rows"].append(row({"Lãi gộp", money(b["grossProfit"]), money(a["grossProfit"]), money(r["delta"]["grossProfit"])}));
    t["rows"].append(row({"Biên", pct(b["marginPct"]), pct(a["marginPct"]), ""}));
    tables.append(t);
  } else if (name == "optimize_combo") {
    auto t = table("Phương án combo theo ngân sách", {"Phương án", "Giá", "Giá vốn", "Lãi gộp", "Biên"});
    int i = 0;
    for (auto& p : r["plans"]) {
      t["rows"].append(row({"Phương án " + std::to_string(++i), money(p["price"]), money(p["cogs"]), money(p["grossProfit"]), pct(p["marginPct"])}));
      data["plans"].append(p);
    }
    tables.append(t);
  } else if (name == "get_proposals" || name == "generate_new_combos") {
    auto t = table(name == "get_proposals" ? "Đề xuất chờ duyệt" : "Combo mới đề xuất", {"Đề xuất", "Lãi gộp dự kiến tăng", "Tác động khách"});
    for (auto& p : r["proposals"]) {
      t["rows"].append(row({p["title"].asString(), money(p["expected"]["deltaGrossProfit"]), impactVi(p["customerImpact"].asString())}));
      data["proposals"].append(p);
    }
    tables.append(t);
  }
}

// ---------- demo intents ----------

bool T(const std::string& n, const std::string& pattern) { return nlu::test(n, pattern); }

Json::Value rangeArgs(const std::string& n) {
  Json::Value a(Json::objectValue);
  if (T(n, R"(\bhom nay\b)")) a["range"] = "today";
  else if (T(n, R"(\b(thang nay)\b)")) a["range"] = "month";
  else if (T(n, R"(\b(30 ngay|thang qua)\b)")) a["range"] = "30d";
  else if (T(n, R"(\b(tuan nay|tuan qua|7 ngay)\b)")) a["range"] = "7d";
  return a;
}

// Longest product name contained in the text (normalized).
const ProductName* findProduct(const std::string& n, const std::vector<ProductName>& ps, const std::string& kind = "") {
  const ProductName* best = nullptr;
  size_t len = 0;
  for (auto& p : ps) {
    if (!kind.empty() && p.kind != kind) continue;
    auto k = norm(p.name);
    if (k.size() > len && (" " + n + " ").find(" " + k + " ") != std::string::npos) { best = &p; len = k.size(); }
  }
  return best;
}

std::string missingNote(const Json::Value& r) {
  for (auto& m : r["missing"]) if (m["field"].asString() == "cost_price") return " Lưu ý: " + m["message"].asString() + ".";
  return "";
}

const char* HELP =
    "Mình chưa hiểu câu hỏi này. Bạn có thể hỏi, ví dụ:\n"
    "• Hôm nay lời bao nhiêu?\n• Món nào lợi nhuận cao nhất?\n• Combo nào biên thấp nhất?\n• Giảm giá combo Cặp Đôi 5% thì sao?\n"
    "• Ngân sách 500.000 nên đề xuất combo nào?\n• Điều chỉnh thực đơn tuần tới\n• Đề xuất 3 combo mới";

}  // namespace

Json::Value Output::json() const {
  Json::Value v(Json::objectValue);
  v["provider"] = provider;
  v["text"] = text;
  v["toolCalls"] = toolCalls;
  v["data"] = data;
  return v;
}

static void initData(Output& out) {
  if (!out.data.isNull()) return;
  out.data = Json::Value(Json::objectValue);
  out.data["tables"] = Json::Value(Json::arrayValue);
  out.data["proposals"] = Json::Value(Json::arrayValue);
  out.data["plans"] = Json::Value(Json::arrayValue);
}

Json::Value callTool(Output& out, const ToolRunner& run, const std::string& name, const Json::Value& args) {
  initData(out);
  Json::Value call(Json::objectValue);
  call["name"] = name;
  call["args"] = args.isObject() ? args : Json::Value(Json::objectValue);
  out.toolCalls.append(call);
  std::clog << "[analyst] tool " << name << " " << toJson(call["args"]) << std::endl;
  Json::Value r = run(name, call["args"]);
  fold(out.data, name, r);
  return r;
}

Output demoReply(const Input& in) {
  Output out;
  out.provider = "demo";
  initData(out);
  const auto n = norm(in.message);
  auto call = [&](const std::string& name, const Json::Value& args) { return callTool(out, in.run, name, args); };

  // "áp dụng đi": never changes data from chat; show pending proposals for the admin to confirm in the UI.
  if (T(n, R"(\b(ap dung|duyet|thuc hien)\b)")) {
    Json::Value a(Json::objectValue);
    auto r = call("get_proposals", a);
    out.text = r["proposals"].empty() ? "Chưa có đề xuất nào đang chờ duyệt. Hãy hỏi “Điều chỉnh thực đơn tuần tới” để tạo đề xuất."
                                      : "Mình không tự áp dụng thay đổi. Có " + std::to_string(r["proposals"].size()) + " đề xuất đang chờ: bấm “Áp dụng” trên từng đề xuất và xác nhận để thực hiện.";
    return out;
  }
  // Price simulation: "giảm giá combo A 5% thì sao".
  std::smatch m;
  static const std::regex pctRe(R"((\d+(?:[.,]\d+)?)\s*%)");
  bool hasPct = std::regex_search(n, m, pctRe);
  if (hasPct && T(n, R"(\b(giam|tang|ha|nang|doi)\b)")) {
    double p = std::stod(replaceAll(m[1].str(), ",", "."));
    if (T(n, R"(\b(giam|ha)\b)")) p = -p;
    const ProductName* prod = findProduct(n, in.products);
    std::string note;
    if (!prod && T(n, R"(\bcombo\b)")) {
      auto combos = call("get_combo_profit", Json::Value(Json::objectValue));
      long long bestQty = -1;
      for (auto& c : combos["combos"])
        if (!c["unitCost"].isNull() && c["qty"].asInt64() > bestQty) {
          bestQty = c["qty"].asInt64();
          for (auto& q : in.products) if (q.id == c["productId"].asInt64()) prod = &q;
        }
      if (prod) note = "Không tìm thấy tên combo trong câu hỏi, mình dùng combo bán chạy nhất (đã có giá vốn): " + prod->name + ". ";
    }
    if (!prod) { out.text = "Bạn muốn mô phỏng giá món/combo nào? Ví dụ: “Giảm giá Combo Cặp Đôi 5% thì sao?”"; return out; }
    Json::Value a(Json::objectValue);
    a["productId"] = Json::Int64(prod->id);
    a["pricePct"] = p;
    auto r = call("simulate_price_change", a);
    if (r.isMember("error")) {
      out.text = note + "Chưa mô phỏng được " + prod->name + ": " + (r["error"].asString() == "cost_missing" ? "món này chưa có giá vốn." : r["error"].asString());
      return out;
    }
    out.text = note + prod->name + ": giá " + vnd(r["oldPrice"].asInt64()) + " → " + vnd(r["newPrice"].asInt64()) + ". Giữ nguyên sản lượng " + std::to_string(r["qty"].asInt64()) +
               " phần của kỳ đang xem, doanh thu thay đổi " + vnd(r["delta"]["revenue"].asInt64()) + ", lãi gộp thay đổi " + vnd(r["delta"]["grossProfit"].asInt64()) +
               " (biên " + pct(r["before"]["marginPct"]) + " → " + pct(r["after"]["marginPct"]) + "). Đây là ước tính khi chưa có dữ liệu co giãn giá.";
    return out;
  }
  // Budget combo: "ngân sách 500.000 nên đề xuất combo nào".
  auto budget = nlu::parseBudget(in.message);
  if (budget && *budget >= 50000 && !T(n, R"(combo moi)")) {
    Json::Value a(Json::objectValue);
    auto people = nlu::parsePeople(in.message);
    a["budget"] = Json::Int64(*budget);
    a["people"] = people ? people->people : 2;
    a["mode"] = nlu::inferMode(in.message).value_or("both");
    auto r = call("optimize_combo", a);
    if (!r["feasible"].asBool() || r["plans"].empty()) {
      out.text = "Với ngân sách " + vnd(*budget) + " cho " + std::to_string(a["people"].asInt()) + " người, chưa có phương án đủ khẩu phần từ các món đã có giá vốn.";
      if (!r["excluded"].empty()) out.text += " (" + std::to_string(r["excluded"].size()) + " món bị loại vì chưa có giá vốn hoặc ngừng bán)";
      return out;
    }
    const auto& p = r["plans"][0];
    std::string list;
    for (auto& i : p["items"]) list += (list.empty() ? "" : ", ") + std::to_string(i["quantity"].asInt()) + "× " + i["name"].asString();
    out.text = "Ngân sách " + vnd(*budget) + " cho " + std::to_string(a["people"].asInt()) + " người, phương án lãi cao nhất: " + list + ". Giá " + vnd(p["price"].asInt64()) +
               ", giá vốn " + vnd(p["cogs"].asInt64()) + ", lãi gộp " + vnd(p["grossProfit"].asInt64()) + " (biên " + pct(p["marginPct"]) + "). Có " +
               std::to_string(r["plans"].size()) + " phương án trong bảng.";
    return out;
  }
  // New combos: "đề xuất 3 combo mới".
  if (T(n, R"(combo moi|tao (them )?combo|de xuat \d+ combo)")) {
    static const std::regex cnt(R"((\d+)\s*combo)");
    int count = std::regex_search(n, m, cnt) ? std::stoi(m[1].str()) : 3;
    count = std::max(1, std::min(5, count));
    Json::Value a(Json::objectValue);
    a["count"] = count;
    auto r = call("generate_new_combos", a);
    if (r["proposals"].empty()) { out.text = "Chưa tạo được combo mới: cần giá vốn cho các món đang bán (dùng “Nhập giá vốn” hoặc “Nạp dữ liệu demo”)."; return out; }
    out.text = "Mình đề xuất " + std::to_string(r["proposals"].size()) + " combo mới (đang chờ duyệt, sẽ tạo ở trạng thái tạm ẩn):";
    for (auto& p : r["proposals"])
      out.text += "\n• " + p["change"]["name"].asString() + ": giá " + vnd(p["change"]["price"].asInt64()) + ", lãi gộp " + vnd(p["expected"]["grossProfit"].asInt64()) + "/combo";
    return out;
  }
  // Combo margin ranking.
  if (T(n, R"(\bcombo\b)") && T(n, R"(\b(bien|lai|loi|loi nhuan)\b)")) {
    auto r = call("get_combo_profit", rangeArgs(n));
    std::vector<Json::Value> cs;
    for (auto& c : r["combos"]) if (!c["marginPct"].isNull()) cs.push_back(c);
    if (cs.empty()) { out.text = "Chưa tính được biên combo vì thiếu giá vốn." + missingNote(r); return out; }
    bool low = T(n, R"(\b(thap|kem|it|te)\b)");
    std::stable_sort(cs.begin(), cs.end(), [&](const Json::Value& a, const Json::Value& b) { return low ? a["marginPct"].asDouble() < b["marginPct"].asDouble() : a["marginPct"].asDouble() > b["marginPct"].asDouble(); });
    const auto& c = cs[0];
    out.text = std::string("Combo có biên ") + (low ? "thấp" : "cao") + " nhất: " + c["name"].asString() + " — giá " + money(c["price"]) + ", giá vốn " + money(c["unitCost"]) +
               ", biên " + pct(c["marginPct"]) + " (giá lẻ thành phần " + money(c["componentsRetail"]) + "). Trung vị biên combo: " + pct(r["medianMarginPct"]) + ".";
    return out;
  }
  // Item ranking.
  if (T(n, R"(\b(mon|san pham)\b)") && T(n, R"(\b(loi nhuan|lai|loi|bien|ban chay|ban cham|ban it)\b)")) {
    Json::Value a = rangeArgs(n);
    bool sales = T(n, R"(\bban (chay|cham|it)\b)");
    bool low = T(n, R"(\b(thap|kem|it|cham|te)\b)");
    a["sort"] = sales ? "qty" : T(n, R"(\bbien\b)") ? "marginPct" : "grossProfit";
    a["order"] = low ? "asc" : "desc";
    a["limit"] = 5;
    auto r = call("get_item_profit", a);
    if (r["items"].empty()) { out.text = "Chưa đủ dữ liệu để xếp hạng món." + missingNote(r); return out; }
    const auto& i = r["items"][0];
    if (!sales && i[a["sort"].asString()].isNull()) { out.text = "Chưa tính được lãi theo món vì thiếu giá vốn." + missingNote(r); return out; }
    out.text = "Đứng đầu (" + r["range"]["label"].asString() + "): " + i["name"].asString() + " — bán " + num(i["qty"]) + " phần, doanh thu " + money(i["revenue"]) + ", lãi gộp " +
               money(i["grossProfit"]) + ", biên " + pct(i["marginPct"]) + "." + (r["usesDemo"].asBool() ? " (có dùng dữ liệu DEMO)" : "");
    return out;
  }
  // Menu adjustments: regenerate proposals.
  if (T(n, R"((dieu chinh|toi uu|cai thien|thay doi).*(thuc don|menu)|thuc don tuan toi)")) {
    Json::Value a(Json::objectValue);
    a["refresh"] = true;
    a["range"] = "7d";
    auto r = call("get_proposals", a);
    if (r["proposals"].empty()) { out.text = "Chưa có đề xuất: cần thêm dữ liệu bán hàng và giá vốn." + missingNote(r); return out; }
    long long total = 0;
    for (auto& p : r["proposals"]) total += p["expected"]["deltaGrossProfit"].asInt64();
    out.text = "Dựa trên 7 ngày gần nhất, có " + std::to_string(r["proposals"].size()) + " đề xuất cho tuần tới (lãi gộp dự kiến tăng tổng " + vnd(total) +
               ", giả định giữ nguyên sản lượng). Các đề xuất đang chờ Admin duyệt:";
    int k = 0;
    for (auto& p : r["proposals"]) { if (++k > 5) break; out.text += "\n• " + p["title"].asString() + ": " + p["proposal"].asString(); }
    return out;
  }
  if (T(n, R"(\b(kpi|chi so)\b)")) {
    auto r = call("get_kpis", rangeArgs(n));
    out.text = "Các KPI trong bảng bên dưới.";
    if (!r["priorities"].empty()) out.text += " Ưu tiên cải thiện: " + r["priorities"][0]["why"].asString() + ".";
    return out;
  }
  // Overview: "hôm nay lời bao nhiêu".
  if (T(n, R"(\b(loi|lai|loi nhuan|doanh thu|doanh so|tong quan|bao nhieu tien|kiem duoc)\b)")) {
    auto r = call("get_overview", rangeArgs(n));
    const auto& k = r["kpi"];
    auto label = r["range"]["label"].asString();
    if (!r["hasData"].asBool()) {
      out.text = label + " chưa có đơn nào (" + (r["dataMode"].asString() == "real" ? "dữ liệu thật" : "dữ liệu " + r["dataMode"].asString()) + "), nên chưa có số liệu.";
      return out;
    }
    out.text = label + ": doanh thu " + money(k["revenue"]) + " từ " + num(k["orders"]) + " đơn (chưa gồm VAT)";
    if (k["grossProfit"].isNull()) out.text += "; chưa tính được lợi nhuận vì thiếu giá vốn." + missingNote(r);
    else {
      out.text += ", giá vốn " + money(k["cogs"]) + ", lợi nhuận gộp " + money(k["grossProfit"]) + " (biên " + pct(k["grossMarginPct"]) + ").";
      if (k["cogsCoveragePct"].asDouble() < 100.0) out.text += " Giá vốn mới phủ " + pct(k["cogsCoveragePct"]) + " doanh thu món.";
    }
    if (r["usesDemo"].asBool()) out.text += " (có dùng dữ liệu DEMO)";
    return out;
  }
  out.text = HELP;
  return out;
}

// ---------- Claude ----------

const char* systemPrompt() {
  return "Bạn là AI Business Analyst của nhà hàng lẩu nướng Lửa Hồng, trợ lý phân tích kinh doanh cho Admin. Trả lời bằng tiếng Việt, ngắn gọn, có cấu trúc.\n"
         "Quy tắc bắt buộc: (1) Mọi con số tài chính (doanh thu, giá vốn, lợi nhuận, biên, giá, KPI) PHẢI lấy nguyên văn từ kết quả tool; không tự tính, không ước lượng, không bịa. "
         "Nếu cần một con số mà chưa có tool trả về thì gọi tool. (2) Khi tool trả null hoặc missing thì nói rõ là chưa đủ dữ liệu. "
         "(3) Nêu rõ khi kết quả dùng dữ liệu DEMO (usesDemo=true) và các giả định (assumptions). "
         "(4) Bạn không thể thay đổi giá, menu hay combo. Đề xuất chỉ được lưu ở trạng thái chờ; Admin phải bấm “Áp dụng” và xác nhận trên giao diện. "
         "Không bao giờ nói là đã áp dụng. (5) Doanh thu không gồm VAT. Tiền tệ VND.";
}

const Json::Value& toolDefs() {
  static const Json::Value defs = [] {
    const std::string filter = R"J("range":{"type":"string","enum":["today","7d","30d","month","custom"]},"from":{"type":"string","description":"YYYY-MM-DD (custom)"},"to":{"type":"string","description":"YYYY-MM-DD (custom)"},"data":{"type":"string","enum":["real","demo","all"]})J";
    const std::vector<std::tuple<const char*, const char*, std::string>> list = {
        {"get_overview", "Revenue, COGS, gross profit, margin, orders, AOV, best combo and daily series for a period.", R"J({"type":"object","properties":{)J" + filter + "}}"},
        {"get_item_profit", "Single dishes ranked by qty, revenue, grossProfit or marginPct, with menu-engineering class.",
         R"J({"type":"object","properties":{"sort":{"type":"string","enum":["qty","revenue","grossProfit","marginPct"]},"order":{"type":"string","enum":["desc","asc"]},"limit":{"type":"integer","minimum":1,"maximum":50},)J" + filter + "}}"},
        {"get_combo_profit", "Combos with price, unit cost, components retail value, margin and sales; medianMarginPct.", R"J({"type":"object","properties":{)J" + filter + "}}"},
        {"get_kpis", "Business KPIs (pricing accuracy, budget compliance, selection time, gross profit, gross margin, AOV) with status, target and basis.", R"J({"type":"object","properties":{)J" + filter + "}}"},
        {"simulate_price_change", "What-if for a price change holding volume constant. Give productId or name, and pricePct (e.g. -5) or newPrice.",
         R"J({"type":"object","properties":{"productId":{"type":"integer"},"name":{"type":"string"},"pricePct":{"type":"number"},"newPrice":{"type":"integer"},)J" + filter + "}}"},
        {"optimize_combo", "Most profitable meal plans within a budget (Σ menu price ≤ budget, ≥1 protein portion per person).",
         R"J({"type":"object","properties":{"budget":{"type":"integer"},"people":{"type":"integer","minimum":1,"maximum":20},"mode":{"type":"string","enum":["hotpot","bbq","both"]}},"required":["budget","people"]})J"},
        {"get_proposals", "Pending improvement proposals. refresh=true regenerates them from the period's data (they stay pending until the admin applies them in the UI).",
         R"J({"type":"object","properties":{"refresh":{"type":"boolean"},)J" + filter + "}}"},
        {"generate_new_combos", "Generate new combo proposals (pending, admin must approve).", R"J({"type":"object","properties":{"count":{"type":"integer","minimum":1,"maximum":5}}})J"},
    };
    Json::Value a(Json::arrayValue);
    for (auto& [name, desc, sch] : list) {
      Json::Value t;
      t["name"] = name;
      t["description"] = desc;
      t["input_schema"] = *parseJson(sch);
      a.append(t);
    }
    return a;
  }();
  return defs;
}

Output claudeReply(const Input& in, const mia::Transport& transport) {
  Output out;
  out.provider = "claude";
  initData(out);
  Json::Value messages(Json::arrayValue);
  size_t start = in.history.size() > 20 ? in.history.size() - 20 : 0;
  for (size_t i = start; i < in.history.size(); ++i) {
    Json::Value m;
    m["role"] = in.history[i].role;
    m["content"] = in.history[i].content;
    messages.append(m);
  }
  Json::Value user;
  user["role"] = "user";
  user["content"] = in.message;
  messages.append(user);
  for (int step = 0; step < 6; ++step) {
    Json::Value body;
    body["model"] = mia::anthropicModel();
    body["max_tokens"] = 16000;
    body["output_config"]["effort"] = "low";
    body["betas"].append("server-side-fallback-2026-07-01");
    body["fallbacks"] = "default";
    Json::Value sys(Json::arrayValue), s0;
    s0["type"] = "text";
    s0["text"] = systemPrompt();
    s0["cache_control"]["type"] = "ephemeral";
    sys.append(s0);
    body["system"] = sys;
    body["tools"] = toolDefs();
    body["messages"] = messages;
    const auto res = transport(body);
    const auto stop = res["stop_reason"].asString();
    if (stop == "refusal") { out.text = "Xin lỗi, mình không hỗ trợ được yêu cầu này. Mình có thể phân tích doanh thu, lợi nhuận, combo và KPI."; return out; }
    if (stop != "tool_use") {
      std::vector<std::string> parts;
      for (auto& b : res["content"]) if (b["type"].asString() == "text") parts.push_back(b["text"].asString());
      out.text = trim(join(parts, "\n"));
      if (out.text.empty()) out.text = "…";
      return out;
    }
    Json::Value assistant;
    assistant["role"] = "assistant";
    assistant["content"] = res["content"];
    messages.append(assistant);
    Json::Value results(Json::arrayValue);
    for (auto& b : res["content"]) {
      if (b["type"].asString() != "tool_use") continue;
      Json::Value r;
      bool isError = false;
      try {
        r = callTool(out, in.run, b["name"].asString(), b["input"]);
        isError = r.isMember("error");
      } catch (const std::exception&) {
        r = Json::Value(Json::objectValue);
        r["error"] = "tool_failed";
        isError = true;
      }
      Json::Value tr;
      tr["type"] = "tool_result";
      tr["tool_use_id"] = b["id"];
      tr["content"] = toJson(r);
      if (isError) tr["is_error"] = true;
      results.append(tr);
    }
    Json::Value u;
    u["role"] = "user";
    u["content"] = results;
    messages.append(u);
  }
  out.text = "Xin lỗi, câu hỏi cần quá nhiều bước. Bạn hỏi cụ thể hơn giúp mình nhé.";
  return out;
}

Output reply(const Input& in) {
  if (!env("ANTHROPIC_API_KEY").empty()) {
    try {
      return claudeReply(in, mia::httpTransport());
    } catch (const std::exception& e) {
      std::clog << "[analyst] claude failed: " << e.what() << std::endl;
      auto out = demoReply(in);
      out.text = "(Không kết nối được Claude, trả lời bằng chế độ demo.) " + out.text;
      return out;
    }
  }
  return demoReply(in);
}

}  // namespace hb::analyst

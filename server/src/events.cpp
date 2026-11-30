#include "events.hpp"

#include <drogon/drogon.h>

#include <memory>
#include <mutex>
#include <vector>

#include "util.hpp"

namespace hb {
namespace {

struct Sub {
  std::shared_ptr<drogon::ResponseStream> stream;
  bool staff;
  std::optional<long long> tableId;
};
std::mutex g_m;
std::vector<Sub> g_subs;

}  // namespace

void subscribe(drogon::ResponseStreamPtr stream, bool staff, std::optional<long long> tableId) {
  std::shared_ptr<drogon::ResponseStream> s(stream.release());
  if (!s->send("retry: 3000\n\n: connected\n\n")) return;
  std::lock_guard<std::mutex> lk(g_m);
  g_subs.push_back({s, staff, tableId});
}

void publish(const std::string& type, std::optional<long long> tableId, const Json::Value& data) {
  auto msg = "event: " + type + "\ndata: " + toJson(data) + "\n\n";
  std::lock_guard<std::mutex> lk(g_m);
  std::vector<Sub> keep;
  for (auto& s : g_subs) {
    bool forMe = s.staff || (tableId && s.tableId && *tableId == *s.tableId);
    if (!forMe || s.stream->send(msg)) keep.push_back(s);
    else s.stream->close();
  }
  g_subs.swap(keep);
}

void startEventPinger() {
  drogon::app().getLoop()->runEvery(20.0, [] {
    std::lock_guard<std::mutex> lk(g_m);
    std::vector<Sub> keep;
    for (auto& s : g_subs) {
      if (s.stream->send(": ping\n\n")) keep.push_back(s);
      else s.stream->close();
    }
    g_subs.swap(keep);
  });
}

size_t subscriberCount() {
  std::lock_guard<std::mutex> lk(g_m);
  return g_subs.size();
}

}  // namespace hb

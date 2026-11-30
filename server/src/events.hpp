// In-process pub/sub feeding Server-Sent Event streams. Single instance only (like the TS version).
#pragma once
#include <drogon/HttpResponse.h>
#include <json/json.h>

#include <optional>
#include <string>

namespace hb {

// Staff/admin subscribers receive every event; customers only events for their table.
void subscribe(drogon::ResponseStreamPtr stream, bool staff, std::optional<long long> tableId);
void publish(const std::string& type, std::optional<long long> tableId, const Json::Value& data);
void startEventPinger();  // ": ping" every 20 s, drops closed streams
size_t subscriberCount();

}  // namespace hb

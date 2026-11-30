// AI Business Analyst chat (admin): Claude tool-use loop or a rule-based Vietnamese demo, both over the same tools.
// No DB access here: the route passes a ToolRunner, so request building and tool dispatch are unit-testable.
#pragma once
#include <json/json.h>

#include <functional>
#include <string>
#include <vector>

#include "mia.hpp"

namespace hb::analyst {

// Runs a backend tool by name; every financial number in a reply comes from these results.
using ToolRunner = std::function<Json::Value(const std::string& name, const Json::Value& args)>;

struct Turn { std::string role, content; };
struct ProductName { long long id = 0; std::string name, kind; };

struct Input {
  std::string message;
  std::vector<Turn> history;          // ≤ 20 earlier turns from the client
  std::vector<ProductName> products;  // for name matching in demo mode
  ToolRunner run;
};

struct Output {
  std::string provider = "demo";  // "claude" | "demo"
  std::string text;
  Json::Value toolCalls = Json::Value(Json::arrayValue);  // [{name,args}]
  Json::Value data;                                       // {tables:[{title,columns,rows}], proposals:[…], plans:[…]}
  Json::Value json() const;
};

const Json::Value& toolDefs();  // Messages API tool definitions
const char* systemPrompt();
Output reply(const Input& in);                                    // Claude when ANTHROPIC_API_KEY is set, else demo
Output demoReply(const Input& in);
Output claudeReply(const Input& in, const mia::Transport& t);     // throws on transport failure
// Calls a tool, records it in toolCalls and folds its result into data (tables/proposals/plans).
Json::Value callTool(Output& out, const ToolRunner& run, const std::string& name, const Json::Value& args);

}  // namespace hb::analyst

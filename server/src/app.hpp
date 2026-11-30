// Process-wide state: configuration and the database handle.
#pragma once
#include <memory>
#include <string>
#include <vector>

#include "db.hpp"

namespace hb {

struct Config {
  std::string host = "0.0.0.0";
  int port = 3100;
  std::string root;        // project root (.env, .data, out/)
  std::string webRoot;     // static frontend (Next.js export)
  std::string uploadDir;
  std::string sqlitePath;
  std::string databaseUrl;
  std::string publicImages;  // public/images/products for seed photo detection
  int threads = 0;
  int tzOffsetSeconds = 7 * 3600;  // APP_TZ offset now (SQLite analytics grouping)
};

Config loadConfig(const std::string& root);
// Project root for .env/.data/out: HOTPOT_ROOT, the working directory, or next to the executable.
std::string findRoot(const char* argv0);
// Per-OS process setup (UTF-8 console on Windows).
void platformInit();
Database& db();
void setDb(std::unique_ptr<Database> d);
const Config& config();
void setConfig(const Config& c);

// Production refuses missing, short or placeholder secrets.
std::vector<std::string> secretProblems();
std::string authSecret();
std::string tableSecret();

// Opens the database, applies the schema and seeds demo data when empty.
void initDatabase();

}  // namespace hb

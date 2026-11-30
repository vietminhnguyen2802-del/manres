#include "app.hpp"

#include <filesystem>
#include <regex>

#include "ba_data.hpp"
#include "lock.hpp"
#include "schema_sql.hpp"
#include "seed.hpp"
#include "util.hpp"
#include "win_compat.hpp"

#if defined(_WIN32)
#include <windows.h>
#elif defined(__APPLE__)
#include <mach-o/dyld.h>
#endif

namespace fs = std::filesystem;

namespace hb {

void platformInit() {
#if defined(_WIN32)
  SetConsoleOutputCP(CP_UTF8);  // Vietnamese log lines render correctly in cmd/PowerShell
#endif
}

static fs::path exeDir(const char* argv0) {
  std::error_code ec;
#if defined(_WIN32)
  wchar_t buf[MAX_PATH * 4];
  DWORD n = GetModuleFileNameW(nullptr, buf, static_cast<DWORD>(sizeof(buf) / sizeof(buf[0])));
  if (n > 0) return fs::path(std::wstring(buf, n)).parent_path();
#elif defined(__APPLE__)
  char buf[4096];
  uint32_t size = sizeof(buf);
  if (_NSGetExecutablePath(buf, &size) == 0) return fs::weakly_canonical(fs::path(buf), ec).parent_path();
#else
  auto p = fs::read_symlink("/proc/self/exe", ec);
  if (!ec) return p.parent_path();
#endif
  return fs::absolute(fs::path(argv0 ? argv0 : "."), ec).parent_path();
}

static bool looksLikeRoot(const fs::path& d) {
  std::error_code ec;
  return fs::exists(d / ".env", ec) || fs::exists(d / ".data", ec) || fs::exists(d / "out" / "index.html", ec);
}

// HOTPOT_ROOT, else the working directory, else the exe folder or up to three parents (server/build/Release).
std::string findRoot(const char* argv0) {
  if (envSet("HOTPOT_ROOT")) return env("HOTPOT_ROOT");
  auto cwd = fs::current_path();
  if (looksLikeRoot(cwd)) return cwd.string();
  auto d = exeDir(argv0);
  for (int i = 0; i < 4 && !d.empty(); ++i, d = d.parent_path()) {
    if (looksLikeRoot(d)) return d.string();
    if (d == d.parent_path()) break;
  }
  return cwd.string();
}

static std::unique_ptr<Database> g_db;
static Config g_cfg;

Database& db() { return *g_db; }
void setDb(std::unique_ptr<Database> d) { g_db = std::move(d); }
const Config& config() { return g_cfg; }
void setConfig(const Config& c) { g_cfg = c; }

static std::string absPath(const std::string& p, const std::string& root) {
  fs::path x(p);
  return (x.is_absolute() ? x : fs::path(root) / x).lexically_normal().string();
}

// UTC offset of an IANA zone right now (called once at startup, before any threads exist).
static int tzOffset(const std::string& zone) {
#ifdef _WIN32
  (void)zone;
  return 7 * 3600;
#else
  const char* old = std::getenv("TZ");
  std::string saved = old ? old : "";
  setenv("TZ", zone.c_str(), 1);
  tzset();
  std::time_t now = std::time(nullptr);
  std::tm tm{};
  localtime_r(&now, &tm);
  int off = static_cast<int>(tm.tm_gmtoff);
  if (old) setenv("TZ", saved.c_str(), 1); else unsetenv("TZ");
  tzset();
  return off;
#endif
}

Config loadConfig(const std::string& rootIn) {
  Config c;
  c.root = fs::absolute(rootIn).lexically_normal().string();
  loadDotEnv((fs::path(c.root) / ".env").string());
  c.host = env("HOST", "0.0.0.0");
  try { c.port = std::stoi(env("PORT", "3100")); } catch (...) { c.port = 3100; }
  c.webRoot = absPath(env("STATIC_DIR", "out"), c.root);
  c.uploadDir = absPath(env("UPLOAD_DIR", ".data/uploads"), c.root);
  c.sqlitePath = absPath(env("DB_PATH", ".data/hotpot.db"), c.root);
  c.databaseUrl = env("DATABASE_URL");
  c.publicImages = absPath("public/images/products", c.root);
  try { c.threads = std::stoi(env("THREADS", "0")); } catch (...) { c.threads = 0; }
  c.tzOffsetSeconds = tzOffset(env("APP_TZ", "Asia/Ho_Chi_Minh"));
  return c;
}

std::vector<std::string> secretProblems() {
  std::vector<std::string> out;
  static const std::regex placeholder("change-?me|dev-only", std::regex::icase);
  for (const char* k : {"JWT_SECRET", "TABLE_SESSION_SECRET"}) {
    auto v = env(k);
    if (v.empty()) out.push_back(std::string(k) + " is not set");
    else if (std::regex_search(v, placeholder)) out.push_back(std::string(k) + " still has the placeholder value");
    else if (v.size() < 32) out.push_back(std::string(k) + " must be at least 32 characters");
  }
  return out;
}

std::string authSecret() { return isProduction() ? env("JWT_SECRET") : env("JWT_SECRET", "dev-only-jwt-secret-change-me-32chars!!"); }
std::string tableSecret() { return isProduction() ? env("TABLE_SESSION_SECRET") : env("TABLE_SESSION_SECRET", "dev-only-table-secret-change-me-32c!!"); }

void initDatabase() {
  const auto& c = config();
  if (c.databaseUrl.empty()) acquireDbLock(c.sqlitePath);
  setDb(Database::open(c.databaseUrl, c.sqlitePath));
  db().exec(db().pg() ? kSchemaPg : kSchemaSqlite);
  ba::migrateBa(db());  // BA columns on databases created before the analyst feature
  seedIfEmpty(db());
}

}  // namespace hb

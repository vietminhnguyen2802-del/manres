// hotpot-cli: maintenance commands that use the same .env/database as the server.
//   hotpot-cli seed                                              wipe ALL data and reload the demo seed
//   hotpot-cli set-password <email> <new-password> [--create-staff "Full Name"]
// SQLite: stop the server first (both commands refuse while it holds <db>.lock).
#include <filesystem>
#include <iostream>
#include <regex>

#include "app.hpp"
#include "crypto.hpp"
#include "lock.hpp"
#include "util.hpp"

using namespace hb;
namespace fs = std::filesystem;

static int usage() {
  std::cerr << "usage:\n  hotpot-cli seed\n  hotpot-cli set-password <email> <new-password> [--create-staff \"Full Name\"]\n";
  return 2;
}

static int seed() {
  const auto& c = config();
  try {
    if (!c.databaseUrl.empty()) {
      auto d = Database::open(c.databaseUrl, "", 1);
      d->exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    } else {
      assertDbFree(c.sqlitePath);
      for (auto suffix : {"", "-wal", "-shm"}) { std::error_code ec; fs::remove(c.sqlitePath + suffix, ec); }
    }
    initDatabase();
    auto n = db().one("SELECT count(*) AS n FROM products")["n"].asInt64();
    std::cout << "Seeded demo data: " << n << " products (" << (c.databaseUrl.empty() ? c.sqlitePath : "PostgreSQL") << ")." << std::endl;
    return 0;
  } catch (const std::exception& e) {
    std::cerr << "Seed failed: " << e.what() << std::endl;
    return 1;
  }
}

static int setPassword(std::vector<std::string> args) {
  auto fail = [](const std::string& m) { std::cerr << "set-password: " << m << std::endl; return 1; };
  std::optional<std::string> staffName;
  auto it = std::find(args.begin(), args.end(), "--create-staff");
  if (it != args.end()) {
    if (it + 1 == args.end()) return fail("usage: hotpot-cli set-password <email> <new-password> [--create-staff \"Full Name\"]");
    staffName = *(it + 1);
    args.erase(it, it + 2);
  }
  if (args.size() != 2) return fail("usage: hotpot-cli set-password <email> <new-password> [--create-staff \"Full Name\"]");
  const auto& email = args[0];
  const auto& password = args[1];
  if (password.size() < 8) return fail("password must be at least 8 characters");
  if (!std::regex_match(email, std::regex(R"([^\s@]+@[^\s@]+\.[^\s@]+)"))) return fail("invalid email: " + email);
  const auto& c = config();
  try {
    std::string where = c.databaseUrl.empty() ? c.sqlitePath : "PostgreSQL (DATABASE_URL)";
    if (c.databaseUrl.empty()) {
      if (!fs::exists(c.sqlitePath)) return fail("no database at " + c.sqlitePath + "; start the app once first (or set DB_PATH / DATABASE_URL)");
      acquireDbLock(c.sqlitePath);
    }
    auto d = Database::open(c.databaseUrl, c.sqlitePath, 1);
    auto hash = bcryptHash(password, 10);
    auto rows = d->query("UPDATE users SET password_hash=$2 WHERE lower(email)=lower($1) RETURNING email, role", {email, hash});
    if (!rows.empty()) {
      std::cout << "Password updated for " << rows[0]["email"].asString() << " (" << rows[0]["role"].asString() << ") in " << where << "." << std::endl;
    } else if (staffName) {
      rows = d->query("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'staff') RETURNING email, role", {*staffName, email, hash});
      std::cout << "Created staff account " << rows[0]["email"].asString() << " in " << where << "." << std::endl;
    } else {
      return fail("no user with email " + email + " (add --create-staff \"Full Name\" to create a staff account)");
    }
    return 0;
  } catch (const std::exception& e) {
    return fail(e.what());
  }
}

int main(int argc, char** argv) {
  platformInit();
  if (argc < 2) return usage();
  setConfig(loadConfig(findRoot(argv[0])));
  std::string cmd = argv[1];
  std::vector<std::string> rest(argv + 2, argv + argc);
  if (cmd == "seed") return seed();
  if (cmd == "set-password") return setPassword(rest);
  return usage();
}

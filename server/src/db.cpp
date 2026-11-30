#include "db.hpp"

#include <libpq-fe.h>
#include <sqlite3.h>

#include <cmath>
#include <filesystem>
#include <regex>
#include <set>

#include "util.hpp"

namespace hb {

Param Param::fromJson(const Json::Value& v) {
  if (v.isNull()) return {};
  if (v.isBool()) return Param(v.asBool());
  if (v.isIntegral()) return Param(static_cast<long long>(v.asInt64()));
  if (v.isDouble()) {
    double d = v.asDouble();
    if (std::floor(d) == d && std::fabs(d) < 9e15) return Param(static_cast<long long>(d));
    return Param(d);
  }
  if (v.isString()) return Param(v.asString());
  return Param(toJson(v));
}

bool DbError::isUnique() const { return code == "23505" || code == "sqlite:2067" || code == "sqlite:1555" || std::string(what()).find("UNIQUE") != std::string::npos; }
bool DbError::isForeignKey() const { return code == "23503" || code == "sqlite:787" || std::string(what()).find("FOREIGN KEY") != std::string::npos; }

Json::Value Conn::one(const std::string& sql, const Params& ps) {
  auto r = query(sql, ps);
  return r.empty() ? Json::Value() : r[0];
}

namespace {

// Computed columns without a declared type that must be booleans in JSON.
const std::set<std::string>& boolNames() {
  static const std::set<std::string> s = {"occupied", "is_active", "is_available", "is_vegetarian", "is_best_seller", "is_recommended"};
  return s;
}

std::string paramText(const Param& p) {
  switch (p.t) {
    case Param::T::Int: return std::to_string(p.i);
    case Param::T::Dbl: { char b[64]; std::snprintf(b, sizeof b, "%.17g", p.d); return b; }
    case Param::T::Bool: return p.b ? "true" : "false";
    case Param::T::Str: return p.s;
    default: return "";
  }
}

// ---------------- PostgreSQL ----------------
class PgConn : public Conn {
 public:
  explicit PgConn(const std::string& url) {
    c_ = PQconnectdb(url.c_str());
    if (PQstatus(c_) != CONNECTION_OK) {
      std::string msg = PQerrorMessage(c_);
      PQfinish(c_);
      c_ = nullptr;
      throw DbError("08001", "PostgreSQL connection failed: " + msg);
    }
    PQsetNoticeProcessor(c_, [](void*, const char*) {}, nullptr);
    exec("SET TIME ZONE 'UTC'");
  }
  ~PgConn() override { if (c_) PQfinish(c_); }

  void ensure() {
    if (PQstatus(c_) == CONNECTION_OK) return;
    PQreset(c_);
    if (PQstatus(c_) != CONNECTION_OK) throw DbError("08006", std::string("PostgreSQL connection lost: ") + PQerrorMessage(c_));
    exec("SET TIME ZONE 'UTC'");
  }

  void exec(const std::string& script) override {
    PGresult* r = PQexec(c_, script.c_str());
    auto st = PQresultStatus(r);
    if (st != PGRES_COMMAND_OK && st != PGRES_TUPLES_OK) throwErr(r);
    PQclear(r);
  }

  Rows query(const std::string& sql, const Params& ps) override {
    ensure();
    std::vector<std::string> texts;
    texts.reserve(ps.size());
    std::vector<const char*> vals;
    for (auto& p : ps) texts.push_back(paramText(p));
    for (size_t k = 0; k < ps.size(); ++k) vals.push_back(ps[k].t == Param::T::Null ? nullptr : texts[k].c_str());
    PGresult* r = PQexecParams(c_, sql.c_str(), static_cast<int>(ps.size()), nullptr, vals.data(), nullptr, nullptr, 0);
    auto st = PQresultStatus(r);
    if (st != PGRES_COMMAND_OK && st != PGRES_TUPLES_OK) throwErr(r);
    Rows out;
    int nr = PQntuples(r), nf = PQnfields(r);
    out.reserve(nr);
    for (int i = 0; i < nr; ++i) {
      Json::Value row(Json::objectValue);
      for (int f = 0; f < nf; ++f) {
        std::string name = PQfname(r, f);
        if (PQgetisnull(r, i, f)) { row[name] = Json::Value(); continue; }
        std::string v(PQgetvalue(r, i, f), PQgetlength(r, i, f));
        switch (PQftype(r, f)) {
          case 16: row[name] = (v == "t"); break;                         // bool
          case 20: case 21: case 23: row[name] = Json::Int64(std::stoll(v)); break;  // int8/2/4
          case 700: case 701: row[name] = std::stod(v); break;            // float
          case 1700: {                                                      // numeric
            double d = std::stod(v);
            if (std::floor(d) == d) row[name] = Json::Int64(static_cast<long long>(d)); else row[name] = d;
            break;
          }
          case 1184: case 1114: row[name] = pgTimestampToIso(v); break;  // timestamptz/timestamp
          case 114: case 3802: { auto j = parseJson(v); row[name] = j ? *j : Json::Value(v); break; }  // json/jsonb
          default: row[name] = v;
        }
      }
      out.push_back(std::move(row));
    }
    PQclear(r);
    return out;
  }

 private:
  [[noreturn]] void throwErr(PGresult* r) {
    const char* code = PQresultErrorField(r, PG_DIAG_SQLSTATE);
    const char* cons = PQresultErrorField(r, PG_DIAG_CONSTRAINT_NAME);
    std::string msg = PQresultErrorMessage(r);
    if (cons) msg += std::string(" [") + cons + "]";
    std::string c = code ? code : "XX000";
    PQclear(r);
    throw DbError(c, msg);
  }
  PGconn* c_ = nullptr;
};

// ---------------- SQLite ----------------
class SqliteConn : public Conn {
 public:
  explicit SqliteConn(const std::string& path) {
    if (sqlite3_open_v2(path.c_str(), &db_, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nullptr) != SQLITE_OK) {
      std::string msg = db_ ? sqlite3_errmsg(db_) : "open failed";
      sqlite3_close(db_);
      db_ = nullptr;
      throw DbError("sqlite:14", "SQLite open failed (" + path + "): " + msg);
    }
    sqlite3_busy_timeout(db_, 10000);
    sqlite3_extended_result_codes(db_, 1);
    exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL;");
  }
  ~SqliteConn() override { if (db_) sqlite3_close(db_); }

  void exec(const std::string& script) override {
    char* err = nullptr;
    if (sqlite3_exec(db_, script.c_str(), nullptr, nullptr, &err) != SQLITE_OK) {
      std::string msg = err ? err : "exec failed";
      sqlite3_free(err);
      throw DbError("sqlite:" + std::to_string(sqlite3_extended_errcode(db_)), msg);
    }
  }

  Rows query(const std::string& sql0, const Params& ps) override {
    std::string sql = translate(sql0);
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &st, nullptr) != SQLITE_OK) fail(st);
    for (size_t k = 0; k < ps.size(); ++k) {
      int idx = static_cast<int>(k + 1);
      const auto& p = ps[k];
      switch (p.t) {
        case Param::T::Null: sqlite3_bind_null(st, idx); break;
        case Param::T::Int: sqlite3_bind_int64(st, idx, p.i); break;
        case Param::T::Dbl: sqlite3_bind_double(st, idx, p.d); break;
        case Param::T::Bool: sqlite3_bind_int(st, idx, p.b ? 1 : 0); break;
        case Param::T::Str: sqlite3_bind_text(st, idx, p.s.c_str(), static_cast<int>(p.s.size()), SQLITE_TRANSIENT); break;
      }
    }
    Rows out;
    int rc;
    while ((rc = sqlite3_step(st)) == SQLITE_ROW) {
      Json::Value row(Json::objectValue);
      int nf = sqlite3_column_count(st);
      for (int f = 0; f < nf; ++f) {
        std::string name = sqlite3_column_name(st, f);
        int ty = sqlite3_column_type(st, f);
        if (ty == SQLITE_NULL) { row[name] = Json::Value(); continue; }
        const char* dt = sqlite3_column_decltype(st, f);
        std::string decl = dt ? upper(dt) : "";
        if (decl.find("BOOL") != std::string::npos || (decl.empty() && boolNames().count(name))) {
          row[name] = sqlite3_column_int64(st, f) != 0;
        } else if (decl.find("JSON") != std::string::npos) {
          std::string v(reinterpret_cast<const char*>(sqlite3_column_text(st, f)), sqlite3_column_bytes(st, f));
          auto j = parseJson(v);
          row[name] = j ? *j : Json::Value(v);
        } else if (ty == SQLITE_INTEGER) {
          row[name] = Json::Int64(sqlite3_column_int64(st, f));
        } else if (ty == SQLITE_FLOAT) {
          double d = sqlite3_column_double(st, f);
          if (std::floor(d) == d && std::fabs(d) < 9e15) row[name] = Json::Int64(static_cast<long long>(d)); else row[name] = d;
        } else {
          row[name] = std::string(reinterpret_cast<const char*>(sqlite3_column_text(st, f)), sqlite3_column_bytes(st, f));
        }
      }
      out.push_back(std::move(row));
    }
    if (rc != SQLITE_DONE) fail(st);
    sqlite3_finalize(st);
    return out;
  }

 private:
  // $1 -> ?1 (numbered, so a parameter can be reused); PostgreSQL-only spellings -> SQLite.
  static std::string translate(const std::string& in) {
    static const std::regex ph(R"(\$(\d+))");
    std::string s = std::regex_replace(in, ph, "?$1");
    s = replaceAll(s, "now()", "strftime('%Y-%m-%dT%H:%M:%fZ','now')");
    s = replaceAll(s, " ILIKE ", " LIKE ");
    return s;
  }
  [[noreturn]] void fail(sqlite3_stmt* st) {
    int ec = sqlite3_extended_errcode(db_);
    std::string msg = sqlite3_errmsg(db_);
    if (st) sqlite3_finalize(st);
    throw DbError("sqlite:" + std::to_string(ec), msg);
  }
  sqlite3* db_ = nullptr;
};

}  // namespace

struct Database::Lease {
  Database& db;
  Conn* c;
  explicit Lease(Database& d) : db(d), c(d.acquire()) {}
  ~Lease() { db.release(c); }
};

std::unique_ptr<Database> Database::open(const std::string& databaseUrl, const std::string& sqlitePath, int poolSize) {
  std::unique_ptr<Database> d(new Database());
  if (!databaseUrl.empty()) {
    d->dialect_ = Dialect::Postgres;
    d->url_ = databaseUrl;
    auto at = databaseUrl.find('@');
    d->describe_ = "PostgreSQL " + (at == std::string::npos ? std::string("(DATABASE_URL)") : databaseUrl.substr(at + 1));
  } else {
    d->dialect_ = Dialect::Sqlite;
    d->url_ = sqlitePath;
    auto parent = std::filesystem::path(sqlitePath).parent_path();
    if (!parent.empty()) std::filesystem::create_directories(parent);
    d->describe_ = "SQLite " + sqlitePath;
    poolSize = 1;  // one writer connection; SQLite serializes writes anyway
  }
  for (int k = 0; k < poolSize; ++k) {
    d->all_.push_back(d->make());
    d->free_.push_back(d->all_.back().get());
  }
  return d;
}

Database::~Database() = default;

std::unique_ptr<Conn> Database::make() {
  if (dialect_ == Dialect::Postgres) return std::make_unique<PgConn>(url_);
  return std::make_unique<SqliteConn>(url_);
}

Conn* Database::acquire() {
  std::unique_lock<std::mutex> lk(m_);
  cv_.wait(lk, [&] { return !free_.empty(); });
  Conn* c = free_.back();
  free_.pop_back();
  return c;
}
void Database::release(Conn* c) {
  { std::lock_guard<std::mutex> lk(m_); free_.push_back(c); }
  cv_.notify_one();
}

Rows Database::query(const std::string& sql, const Params& ps) {
  Lease l(*this);
  return l.c->query(sql, ps);
}
Json::Value Database::one(const std::string& sql, const Params& ps) {
  Lease l(*this);
  return l.c->one(sql, ps);
}
void Database::exec(const std::string& script) {
  Lease l(*this);
  l.c->exec(script);
}
void Database::tx(const std::function<void(Conn&)>& fn) {
  Lease l(*this);
  l.c->exec(pg() ? "BEGIN" : "BEGIN IMMEDIATE");
  try {
    fn(*l.c);
    l.c->exec("COMMIT");
  } catch (...) {
    try { l.c->exec("ROLLBACK"); } catch (...) {}
    throw;
  }
}

std::string Database::now() const { return pg() ? "now()" : "strftime('%Y-%m-%dT%H:%M:%fZ','now')"; }
std::string Database::ago(int amount, const std::string& unit) const {
  if (pg()) return "now() - interval '" + std::to_string(amount) + " " + unit + "'";
  return "strftime('%Y-%m-%dT%H:%M:%fZ','now','-" + std::to_string(amount) + " " + unit + "')";
}
std::string Database::inList(const std::vector<int64_t>& ids, Params& ps) {
  std::vector<std::string> ph;
  for (auto id : ids) { ps.emplace_back(static_cast<long long>(id)); ph.push_back("$" + std::to_string(ps.size())); }
  return ph.empty() ? "(NULL)" : "(" + join(ph, ",") + ")";
}
std::string Database::inList(const std::vector<std::string>& ids, Params& ps) {
  std::vector<std::string> ph;
  for (auto& id : ids) { ps.emplace_back(id); ph.push_back("$" + std::to_string(ps.size())); }
  return ph.empty() ? "(NULL)" : "(" + join(ph, ",") + ")";
}

}  // namespace hb

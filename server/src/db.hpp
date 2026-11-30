// Database access: PostgreSQL (libpq) or embedded SQLite, same SQL with $1..$n placeholders.
// Rows come back as JSON objects typed like node-postgres (ints, booleans, ISO timestamps, parsed JSON).
#pragma once
#include <json/json.h>

#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace hb {

struct Param {
  enum class T { Null, Int, Dbl, Bool, Str } t = T::Null;
  int64_t i = 0;
  double d = 0;
  bool b = false;
  std::string s;
  Param() = default;
  Param(std::nullptr_t) {}
  Param(int v) : t(T::Int), i(v) {}
  Param(long v) : t(T::Int), i(v) {}
  Param(long long v) : t(T::Int), i(v) {}
  Param(unsigned v) : t(T::Int), i(v) {}
  Param(unsigned long v) : t(T::Int), i(static_cast<int64_t>(v)) {}
  Param(double v) : t(T::Dbl), d(v) {}
  Param(bool v) : t(T::Bool), b(v) {}
  Param(const char* v) : t(T::Str), s(v) {}
  Param(std::string v) : t(T::Str), s(std::move(v)) {}
  Param(std::string_view v) : t(T::Str), s(v) {}
  template <class X>
  Param(const std::optional<X>& o) : Param() { if (o) *this = Param(*o); }
  static Param fromJson(const Json::Value& v);
};
using Params = std::vector<Param>;
using Rows = std::vector<Json::Value>;

class DbError : public std::runtime_error {
 public:
  DbError(std::string code, const std::string& msg) : std::runtime_error(msg), code(std::move(code)) {}
  std::string code;  // SQLSTATE (PostgreSQL) or "sqlite:<n>"
  bool isUnique() const;
  bool isForeignKey() const;
};

enum class Dialect { Postgres, Sqlite };

class Conn {
 public:
  virtual ~Conn() = default;
  virtual Rows query(const std::string& sql, const Params& ps) = 0;
  virtual void exec(const std::string& script) = 0;  // multi-statement, no params
  Json::Value one(const std::string& sql, const Params& ps = {});  // first row or null
};

class Database {
 public:
  // DATABASE_URL (postgres://...) when set, otherwise SQLite at sqlitePath.
  static std::unique_ptr<Database> open(const std::string& databaseUrl, const std::string& sqlitePath, int poolSize = 6);
  ~Database();
  Dialect dialect() const { return dialect_; }
  bool pg() const { return dialect_ == Dialect::Postgres; }
  std::string describe() const { return describe_; }

  Rows query(const std::string& sql, const Params& ps = {});
  Json::Value one(const std::string& sql, const Params& ps = {});
  void exec(const std::string& script);
  // Runs fn inside BEGIN/COMMIT on one connection; rolls back on exception.
  void tx(const std::function<void(Conn&)>& fn);

  // Dialect helpers
  std::string now() const;                              // current timestamp expression
  std::string ago(int amount, const std::string& unit) const;  // now() - amount unit ("hours","minutes","days")
  // "IN ($k,$k+1,...)" for a list of ints, appending to ps.
  static std::string inList(const std::vector<int64_t>& ids, Params& ps);
  static std::string inList(const std::vector<std::string>& ids, Params& ps);

 private:
  Database() = default;
  struct Lease;
  std::unique_ptr<Conn> make();
  Conn* acquire();
  void release(Conn* c);
  Dialect dialect_ = Dialect::Sqlite;
  std::string url_, describe_;
  std::vector<std::unique_ptr<Conn>> all_;
  std::vector<Conn*> free_;
  std::mutex m_;
  std::condition_variable cv_;
};

}  // namespace hb

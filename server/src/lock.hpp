// "<db>.lock" holding the owner PID: the seed/set-password tools refuse to touch the SQLite file
// while the server (or another tool) is using it.
#pragma once
#include <string>

namespace hb {

int lockOwner(const std::string& dbPath);    // live PID other than ours, or 0
void assertDbFree(const std::string& dbPath);  // throws std::runtime_error when in use
void acquireDbLock(const std::string& dbPath);  // assert free + write our PID; released at exit
void releaseDbLock();

}  // namespace hb

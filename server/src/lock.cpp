#include "lock.hpp"

#include <cerrno>
#include <csignal>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <stdexcept>

#ifdef _WIN32
#include <process.h>
#include <windows.h>
#define getpid _getpid
#else
#include <unistd.h>
#endif

namespace hb {

static std::string g_lock;

static bool alive(int pid) {
#ifdef _WIN32
  HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, static_cast<DWORD>(pid));
  if (!h) return false;
  DWORD code = 0;
  bool running = GetExitCodeProcess(h, &code) && code == STILL_ACTIVE;
  CloseHandle(h);
  return running;
#else
  return kill(pid, 0) == 0 || errno == EPERM;
#endif
}

int lockOwner(const std::string& dbPath) {
  std::ifstream f(dbPath + ".lock");
  int pid = 0;
  if (!(f >> pid)) return 0;
  return pid > 0 && pid != static_cast<int>(getpid()) && alive(pid) ? pid : 0;
}

void assertDbFree(const std::string& dbPath) {
  if (int pid = lockOwner(dbPath))
    throw std::runtime_error("database " + dbPath + " is in use by process " + std::to_string(pid) + "; stop the app first");
}

void releaseDbLock() {
  if (g_lock.empty()) return;
  std::ifstream f(g_lock);
  int pid = 0;
  if (f >> pid && pid == static_cast<int>(getpid())) { f.close(); std::error_code ec; std::filesystem::remove(g_lock, ec); }
  g_lock.clear();
}

void acquireDbLock(const std::string& dbPath) {
  assertDbFree(dbPath);
  std::filesystem::create_directories(std::filesystem::path(dbPath).parent_path());
  g_lock = dbPath + ".lock";
  std::ofstream(g_lock) << getpid();
  std::atexit(releaseDbLock);
}

}  // namespace hb

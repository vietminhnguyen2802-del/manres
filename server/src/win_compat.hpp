// POSIX helpers that MSVC lacks (setenv, gmtime_r, localtime_r, timegm). No-op on other platforms.
#pragma once
#if defined(_WIN32) && defined(__cplusplus)
#include <cstdlib>
#include <ctime>
#include <drogon/utils/Utilities.h>  // declares the timegm that Drogon exports on Windows

inline int setenv(const char* k, const char* v, int overwrite) {
  if (!overwrite && std::getenv(k)) return 0;
  return _putenv_s(k, v);
}
inline int unsetenv(const char* k) { return _putenv_s(k, ""); }
inline std::tm* gmtime_r(const std::time_t* t, std::tm* r) { return gmtime_s(r, t) == 0 ? r : nullptr; }
inline std::tm* localtime_r(const std::time_t* t, std::tm* r) { return localtime_s(r, t) == 0 ? r : nullptr; }
#endif

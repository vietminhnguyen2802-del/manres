// hotpot-server: Lửa Hồng HTTP server (Drogon). One process serves the REST API, SSE and the static frontend.
#include <drogon/drogon.h>

#include <cstdlib>
#include <filesystem>
#include <iostream>

#include "app.hpp"
#include "events.hpp"
#include "http.hpp"
#include "routes.hpp"
#include "util.hpp"

using namespace drogon;

int main(int /*argc*/, char** argv) {
  using namespace hb;
  platformInit();
  setConfig(loadConfig(findRoot(argv[0])));
  const auto& c = config();

  if (isProduction()) {
    auto p = secretProblems();
    if (!p.empty()) {
      std::cerr << "\n[hotpot-bbq] Refusing to start in production:\n";
      for (auto& s : p) std::cerr << "  - " << s << "\n";
      std::cerr << "Set strong random values (>= 32 chars) in .env, e.g. `openssl rand -hex 32`.\n" << std::endl;
      return 1;
    }
  }
  try {
    initDatabase();
  } catch (const std::exception& e) {
    std::cerr << "[hotpot-bbq] database error: " << e.what() << std::endl;
    return 1;
  }

  registerAuthRoutes();
  registerMenuRoutes();
  registerOrderRoutes();
  registerAdminRoutes();
  registerChatRoutes();
  registerBaRoutes();
  registerStaticRoutes();
  startEventPinger();

  app().setExceptionHandler([](const std::exception& e, const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb) {
    LOG_ERROR << req->methodString() << " " << req->path() << ": " << e.what();
    cb(bad("internal_error", 500));
  });

  std::filesystem::create_directories(c.uploadDir);
#ifdef _WIN32
  // Windows resolves "localhost" to ::1 first and waits ~2 s before trying IPv4; listen on both.
  if (c.host == "0.0.0.0") app().addListener("::", static_cast<uint16_t>(c.port));
#endif
  app()
      .addListener(c.host, static_cast<uint16_t>(c.port))
      .setThreadNum(static_cast<size_t>(c.threads))
      .setDocumentRoot((std::filesystem::temp_directory_path() / "hotpot-empty-root").string())  // static files: routes_static.cpp
      .setFileTypes({})
      .setImplicitPageEnable(false)
      .setClientMaxBodySize(8 * 1024 * 1024)
      .setClientMaxMemoryBodySize(8 * 1024 * 1024)
      .setUploadPath((std::filesystem::temp_directory_path() / "hotpot-uploads").string())
            .setLogLevel(trantor::Logger::kWarn)
      .setServerHeaderField("hotpot-server");
  std::cout << "Lửa Hồng server on http://" << c.host << ":" << c.port << "  (" << db().describe() << ", static " << c.webRoot << ")" << std::endl;
  app().run();
  return 0;
}

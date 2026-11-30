// Serves the Next.js static export (STATIC_DIR, default ./out) from the default handler (Drogon's own
// static router is disabled: it answers 403 for directories such as out/admin/).
// URL -> file, path.html, path/index.html; /product/<n> -> product.html; otherwise 404.html.
#include <filesystem>
#include <regex>

#include "app.hpp"
#include "http.hpp"
#include "routes.hpp"
#include "util.hpp"

namespace fs = std::filesystem;
using namespace drogon;

namespace hb {
namespace {

std::optional<fs::path> resolve(const std::string& urlPath) {
  fs::path root = config().webRoot;
  std::string p = urlPath;
  while (!p.empty() && p.back() == '/') p.pop_back();
  for (auto& seg : split(p, '/')) if (seg == ".." || seg == ".") return std::nullopt;
  std::vector<fs::path> tries;
  if (p.empty()) tries = {root / "index.html"};
  else {
    auto rel = fs::path(p.substr(1));
    tries = {root / rel, root / (rel.string() + ".html"), root / rel / "index.html"};
  }
  std::error_code ec;
  for (auto& t : tries) if (fs::is_regular_file(t, ec)) return t;
  return std::nullopt;
}

Res fileResponse(const fs::path& file, const std::string& urlPath, int status = 200) {
  auto res = HttpResponse::newFileResponse(file.string());
  res->setStatusCode(static_cast<HttpStatusCode>(status));
  auto ext = file.extension().string();
  if (ext == ".html") res->setContentTypeString("text/html; charset=utf-8");
  else if (ext == ".txt") res->setContentTypeString("text/plain; charset=utf-8");
  else if (ext == ".woff2") res->setContentTypeString("font/woff2");
  else if (ext == ".webmanifest") res->setContentTypeString("application/manifest+json");
  // Hashed build assets are immutable; pages revalidate so a new build shows up at once.
  if (startsWith(urlPath, "/_next/static/")) res->addHeader("Cache-Control", "public, max-age=31536000, immutable");
  else if (ext == ".html" || ext == ".txt") res->addHeader("Cache-Control", "no-cache");
  else res->addHeader("Cache-Control", "public, max-age=3600");
  return res;
}

}  // namespace

void registerStaticRoutes() {
  app().setDefaultHandler([](const Req& req, Cb&& cb) {
    const auto& path = req->path();
    if (startsWith(path, "/api/") || path == "/api") return cb(bad("not_found", 404));
    if (req->method() != Get && req->method() != Head) return cb(bad("method_not_allowed", 405));
    // Uploaded images are served only through /api/uploads/<name>.
    if (auto f = startsWith(path, "/uploads/") ? std::nullopt : resolve(path)) return cb(fileResponse(*f, path));
    // Products added after the build have no pre-rendered page: product.html reads the id from the URL.
    static const std::regex product("^/product/\\d+/?$");
    if (std::regex_match(path, product))
      if (auto f = resolve("/product")) return cb(fileResponse(*f, path));
    auto nf = fs::path(config().webRoot) / "404.html";
    std::error_code ec;
    if (fs::is_regular_file(nf, ec)) return cb(fileResponse(nf, path, 404));
    cb(text("Not found", 404));
  });
}

}  // namespace hb

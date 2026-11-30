#include "qr.hpp"

#include <zlib.h>

#include <algorithm>
#include <vector>

#include "crypto.hpp"
#include "qrcodegen.hpp"
#include "util.hpp"

namespace hb {
namespace {

void be32(std::string& out, uint32_t v) {
  out += static_cast<char>((v >> 24) & 0xff); out += static_cast<char>((v >> 16) & 0xff);
  out += static_cast<char>((v >> 8) & 0xff); out += static_cast<char>(v & 0xff);
}

void chunk(std::string& png, const char* type, const std::string& data) {
  be32(png, static_cast<uint32_t>(data.size()));
  std::string td = std::string(type, 4) + data;
  png += td;
  be32(png, static_cast<uint32_t>(crc32(0, reinterpret_cast<const Bytef*>(td.data()), static_cast<uInt>(td.size()))));
}

// 8-bit grayscale PNG from a row-major pixel buffer.
std::string encodePng(const std::vector<uint8_t>& px, int w, int h) {
  std::string raw;
  raw.reserve(static_cast<size_t>((w + 1) * h));
  for (int y = 0; y < h; ++y) {
    raw += '\0';  // filter: none
    raw.append(reinterpret_cast<const char*>(&px[static_cast<size_t>(y * w)]), static_cast<size_t>(w));
  }
  uLongf len = compressBound(static_cast<uLong>(raw.size()));
  std::string z(len, '\0');
  compress2(reinterpret_cast<Bytef*>(z.data()), &len, reinterpret_cast<const Bytef*>(raw.data()), static_cast<uLong>(raw.size()), 9);
  z.resize(len);
  std::string png("\x89PNG\r\n\x1a\n", 8), ihdr;
  be32(ihdr, static_cast<uint32_t>(w));
  be32(ihdr, static_cast<uint32_t>(h));
  ihdr += std::string("\x08\x00\x00\x00\x00", 5);  // 8-bit, grayscale, deflate, no filter, no interlace
  chunk(png, "IHDR", ihdr);
  chunk(png, "IDAT", z);
  chunk(png, "IEND", "");
  return png;
}

}  // namespace

std::string qrPngDataUrl(const std::string& text, int widthPx, int margin) {
  auto qr = qrcodegen::QrCode::encodeText(text.c_str(), qrcodegen::QrCode::Ecc::MEDIUM);
  int modules = qr.getSize() + 2 * margin;
  int scale = std::max(1, widthPx / modules);
  int dim = modules * scale;
  std::vector<uint8_t> px(static_cast<size_t>(dim * dim), 255);
  for (int y = 0; y < qr.getSize(); ++y)
    for (int x = 0; x < qr.getSize(); ++x)
      if (qr.getModule(x, y))
        for (int dy = 0; dy < scale; ++dy)
          std::fill_n(&px[static_cast<size_t>(((y + margin) * scale + dy) * dim + (x + margin) * scale)], scale, 0);
  return "data:image/png;base64," + base64(encodePng(px, dim, dim));
}

Json::Value tableQr(const std::string& origin, const Json::Value& t) {
  auto num = t["table_number"].asString();
  auto url = origin + "/menu?table=" + urlEncode(num) + "&k=" + t["qr_key"].asString();
  Json::Value o(Json::objectValue);
  o["table"] = num;
  o["pin"] = t["pin"];
  o["url"] = url;
  o["dataUrl"] = qrPngDataUrl(url);
  return o;
}

}  // namespace hb

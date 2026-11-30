// Table QR codes as PNG data URLs (nayuki qrcodegen + a tiny zlib PNG writer).
#pragma once
#include <json/json.h>

#include <string>

namespace hb {

std::string qrPngDataUrl(const std::string& text, int widthPx = 480, int margin = 2);
// {table, pin, url, dataUrl} like the TS tableQr().
Json::Value tableQr(const std::string& origin, const Json::Value& tableRow);

}  // namespace hb

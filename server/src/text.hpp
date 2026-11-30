// Vietnamese-aware text helpers (diacritic folding, money formatting).
#pragma once
#include <string>
#include <string_view>

namespace hb {

// Lower-case, strip Vietnamese/Latin diacritics, đ->d, collapse spaces (port of nlu.norm).
std::string norm(std::string_view s);
// True when the text contains a Vietnamese-only letter (ă â đ ê ô ơ ư or a toned vowel).
bool hasVietnameseMarks(std::string_view s);
// Unicode code point count (zod length checks).
size_t utf8Length(std::string_view s);
// 129000 -> "129.000 ₫" (Intl vi-VN + " ₫").
std::string fmtVnd(long long n);
// Slug for categories/products: "Lẩu Bò" -> "lau-bo".
std::string slugify(std::string_view s);

}  // namespace hb

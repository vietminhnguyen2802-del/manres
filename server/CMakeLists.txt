cmake_minimum_required(VERSION 3.20)
project(hotpot_server LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

option(HOTPOT_ASAN "Build with AddressSanitizer + UBSan" OFF)
option(HOTPOT_TESTS "Build Catch2 unit tests" ON)

find_package(Drogon CONFIG REQUIRED)
find_package(OpenSSL REQUIRED)
find_package(ZLIB REQUIRED)
# SQLite: plain include/library variables (Drogon ships its own FindSQLite3 without imported targets).
find_path(HOTPOT_SQLITE_INCLUDE sqlite3.h HINTS /opt/homebrew/opt/sqlite/include /usr/local/opt/sqlite/include)
find_library(HOTPOT_SQLITE_LIB NAMES sqlite3 HINTS /opt/homebrew/opt/sqlite/lib /usr/local/opt/sqlite/lib)
if(NOT HOTPOT_SQLITE_INCLUDE OR NOT HOTPOT_SQLITE_LIB)
  message(FATAL_ERROR "SQLite3 not found (brew install sqlite / apt install libsqlite3-dev / vcpkg install sqlite3)")
endif()
# libpq: Homebrew keeps it keg-only; vcpkg/Debian provide it on the default paths.
find_package(PostgreSQL QUIET)
if(NOT PostgreSQL_FOUND)
  find_path(PostgreSQL_INCLUDE_DIRS libpq-fe.h HINTS /opt/homebrew/opt/libpq/include /usr/local/opt/libpq/include /usr/include/postgresql)
  find_library(PostgreSQL_LIBRARIES pq HINTS /opt/homebrew/opt/libpq/lib /usr/local/opt/libpq/lib)
  if(NOT PostgreSQL_INCLUDE_DIRS OR NOT PostgreSQL_LIBRARIES)
    message(FATAL_ERROR "libpq not found (brew install libpq / apt install libpq-dev / vcpkg install libpq)")
  endif()
endif()

# Embed both schemas so the binary does not depend on the working directory.
set(SCHEMA_HDR ${CMAKE_BINARY_DIR}/generated/schema_sql.hpp)
file(READ ${CMAKE_SOURCE_DIR}/../db/schema.pg.sql SCHEMA_PG)
file(READ ${CMAKE_SOURCE_DIR}/../db/schema.sqlite.sql SCHEMA_SQLITE)
configure_file(${CMAKE_SOURCE_DIR}/cmake/schema_sql.hpp.in ${SCHEMA_HDR} @ONLY)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${CMAKE_SOURCE_DIR}/../db/schema.pg.sql ${CMAKE_SOURCE_DIR}/../db/schema.sqlite.sql)

# Third-party (vendored, compiled without our warning flags).
add_library(hotpot_third_party STATIC
  third_party/crypt_blowfish/crypt_blowfish.c
  third_party/qrcodegen/qrcodegen.cpp)
target_include_directories(hotpot_third_party PUBLIC third_party/crypt_blowfish third_party/qrcodegen)

# Everything under src/ except the two entry points; other agents add modules here (e.g. src/mia/).
file(GLOB_RECURSE HOTPOT_SOURCES CONFIGURE_DEPENDS ${CMAKE_SOURCE_DIR}/src/*.cpp)
list(FILTER HOTPOT_SOURCES EXCLUDE REGEX ".*/src/(main|cli)\\.cpp$")
add_library(hotpot_core STATIC ${HOTPOT_SOURCES})
target_include_directories(hotpot_core PUBLIC src ${CMAKE_BINARY_DIR}/generated ${PostgreSQL_INCLUDE_DIRS} ${HOTPOT_SQLITE_INCLUDE})
target_link_libraries(hotpot_core PUBLIC hotpot_third_party Drogon::Drogon OpenSSL::SSL OpenSSL::Crypto ZLIB::ZLIB ${HOTPOT_SQLITE_LIB} ${PostgreSQL_LIBRARIES})

set(HOTPOT_WARNINGS -Wall -Wextra)
if(MSVC)
  set(HOTPOT_WARNINGS /W4)
  # windows.h min/max macros, CRT "unsafe" warnings, Vietnamese string literals.
  target_compile_definitions(hotpot_core PUBLIC NOMINMAX WIN32_LEAN_AND_MEAN _CRT_SECURE_NO_WARNINGS)
  target_compile_options(hotpot_core PUBLIC /utf-8)
  target_compile_options(hotpot_third_party PRIVATE /utf-8)
endif()
if(WIN32)
  # GetAdaptersAddresses (LAN IP for QR links).
  target_link_libraries(hotpot_core PUBLIC iphlpapi ws2_32)
endif()
target_compile_options(hotpot_core PRIVATE ${HOTPOT_WARNINGS})

if(HOTPOT_ASAN AND NOT MSVC)
  foreach(t hotpot_core hotpot_third_party)
    target_compile_options(${t} PUBLIC -fsanitize=address,undefined -fno-omit-frame-pointer)
    target_link_options(${t} PUBLIC -fsanitize=address,undefined)
  endforeach()
endif()

add_executable(hotpot-server src/main.cpp)
target_link_libraries(hotpot-server PRIVATE hotpot_core)
target_compile_options(hotpot-server PRIVATE ${HOTPOT_WARNINGS})

add_executable(hotpot-cli src/cli.cpp)
target_link_libraries(hotpot-cli PRIVATE hotpot_core)
target_compile_options(hotpot-cli PRIVATE ${HOTPOT_WARNINGS})

install(TARGETS hotpot-server hotpot-cli RUNTIME DESTINATION bin)

if(HOTPOT_TESTS)
  enable_testing()
  add_library(hotpot_catch2 STATIC third_party/catch2/catch_amalgamated.cpp)
  target_include_directories(hotpot_catch2 PUBLIC third_party/catch2)
  file(GLOB_RECURSE HOTPOT_TEST_SOURCES CONFIGURE_DEPENDS ${CMAKE_SOURCE_DIR}/tests/*.cpp)
  add_executable(hotpot-tests ${HOTPOT_TEST_SOURCES})
  target_link_libraries(hotpot-tests PRIVATE hotpot_core hotpot_catch2)
  target_compile_options(hotpot-tests PRIVATE ${HOTPOT_WARNINGS})
  add_test(NAME unit COMMAND hotpot-tests)
endif()

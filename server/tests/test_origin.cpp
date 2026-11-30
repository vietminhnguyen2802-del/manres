#include <catch_amalgamated.hpp>

#include "origin.hpp"

using namespace hb;

namespace {
std::vector<NetIf> macIfs() {
  return {{"lo0", "127.0.0.1", true, true},
          {"bridge100", "192.168.64.1", true, false},
          {"utun3", "10.8.0.2", true, false},
          {"en0", "192.168.100.114", true, false}};
}
}  // namespace

TEST_CASE("APP_URL wins and loses its trailing slash") {
  OriginInput in{.appUrl = "https://order.example.vn//", .host = "localhost:3100"};
  in.ifs = macIfs();
  auto r = chooseOrigin(in);
  CHECK(r.origin == "https://order.example.vn");
  CHECK(r.source == "APP_URL");
  CHECK_FALSE(r.warning);
}

TEST_CASE("non-loopback request host is used as-is") {
  OriginInput in{.host = "192.168.1.60:3100"};
  auto r = chooseOrigin(in);
  CHECK(r.origin == "http://192.168.1.60:3100");
  CHECK(r.source == "request");
  OriginInput fw{.host = "order.example.vn", .proto = "https"};
  CHECK(chooseOrigin(fw).origin == "https://order.example.vn");
}

TEST_CASE("loopback host falls back to the physical LAN address") {
  for (auto h : {"localhost:3100", "127.0.0.1:3100", "[::1]:3100", "0.0.0.0:3100"}) {
    OriginInput in{.host = h, .serverPort = 3100};
    in.ifs = macIfs();
    auto r = chooseOrigin(in);
    CHECK(r.origin == "http://192.168.100.114:3100");
    CHECK(r.source == "lan-auto");
    CHECK_FALSE(r.warning);
  }
}

TEST_CASE("port comes from the Host header, else the server port") {
  OriginInput in{.host = "localhost:3300", .serverPort = 3100};
  in.ifs = macIfs();
  CHECK(chooseOrigin(in).origin == "http://192.168.100.114:3300");
  OriginInput noPort{.host = "localhost", .serverPort = 3100};
  noPort.ifs = macIfs();
  CHECK(chooseOrigin(noPort).origin == "http://192.168.100.114:3100");
}

TEST_CASE("no usable interface keeps loopback with a warning") {
  OriginInput in{.host = "localhost:3100"};
  in.ifs = {{"lo0", "127.0.0.1", true, true}, {"en5", "169.254.10.2", true, false}, {"en1", "192.168.5.9", false, false}};
  auto r = chooseOrigin(in);
  CHECK(r.source == "loopback");
  CHECK(r.warning);
  CHECK(r.origin == "http://localhost:3100");
}

TEST_CASE("inside Docker the container IP is never used") {
  OriginInput in{.host = "localhost:3000", .inDocker = true, .serverPort = 3000};
  in.ifs = {{"eth0", "172.18.0.3", true, false}};
  auto r = chooseOrigin(in);
  CHECK(r.source == "loopback");
  CHECK(r.warning);
}

TEST_CASE("LAN pick prefers 192.168, then 10, then 172.16-31, and skips virtual adapters") {
  CHECK(pickLanIp({{"eth0", "10.0.0.5"}, {"wlan0", "192.168.1.7"}}) == "192.168.1.7");
  CHECK(pickLanIp({{"eth0", "172.20.1.5"}, {"eth1", "10.1.1.1"}}) == "10.1.1.1");
  CHECK(pickLanIp({{"vEthernet (WSL)", "192.168.80.1"}, {"Ethernet", "10.12.0.8"}}) == "10.12.0.8");
  CHECK(pickLanIp({{"docker0", "172.17.0.1"}, {"br-1234", "172.19.0.1"}}).empty());
  CHECK(pickLanIp({{"Wi-Fi", "192.168.0.20"}, {"Ethernet 2", "192.168.56.1"}}) == "192.168.0.20");
}

TEST_CASE("loopback host detection") {
  CHECK(isLoopbackHost(""));
  CHECK(isLoopbackHost("LOCALHOST:3100"));
  CHECK(isLoopbackHost("127.0.0.1"));
  CHECK(isLoopbackHost("[::1]:80"));
  CHECK_FALSE(isLoopbackHost("192.168.1.2:3100"));
  CHECK_FALSE(isLoopbackHost("order.example.vn"));
}

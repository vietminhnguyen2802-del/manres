// Address printed into table QR codes: APP_URL, else the request host, else the machine's LAN IPv4.
#pragma once
#include <string>
#include <vector>

namespace hb {

struct NetIf {
  std::string name;  // en0, eth0, "Wi-Fi", "vEthernet (WSL)"…
  std::string ipv4;
  bool up = true;
  bool loopback = false;
};

struct OriginInput {
  std::string appUrl;  // APP_URL as configured (may be empty)
  std::string host;    // X-Forwarded-Host or Host header, may carry ":port"
  std::string proto;   // X-Forwarded-Proto (empty = http)
  bool inDocker = false;
  int serverPort = 3100;
  std::vector<NetIf> ifs;
};

struct OriginResult {
  std::string origin;
  std::string source;  // "APP_URL" | "request" | "lan-auto" | "loopback"
  bool warning = false;  // phones cannot open this origin; set APP_URL or open admin via the LAN IP
};

// Pure decision (unit-tested); listInterfaces() supplies real interfaces.
OriginResult chooseOrigin(const OriginInput& in);
bool isLoopbackHost(const std::string& host);
// Best LAN IPv4 among interfaces, empty when none qualifies.
std::string pickLanIp(const std::vector<NetIf>& ifs);
std::vector<NetIf> listInterfaces();
// Running inside a container (HOTPOT_IN_DOCKER=1 or /.dockerenv): detected IPs are the container's own.
bool inDocker();

}  // namespace hb

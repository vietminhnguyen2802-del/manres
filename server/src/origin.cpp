#include "origin.hpp"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <filesystem>

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#else
#include <arpa/inet.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#endif

namespace hb {

namespace {

std::string lower(std::string s) {
  for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return s;
}

// Host part of "host[:port]" / "[v6]:port".
std::string hostOnly(const std::string& h) {
  if (!h.empty() && h[0] == '[') {
    auto e = h.find(']');
    return e == std::string::npos ? h : h.substr(1, e - 1);
  }
  if (std::count(h.begin(), h.end(), ':') > 1) return h;  // bare IPv6
  auto c = h.find(':');
  return c == std::string::npos ? h : h.substr(0, c);
}

int hostPort(const std::string& h) {
  auto c = h.rfind(':');
  if (c == std::string::npos || (h[0] != '[' && std::count(h.begin(), h.end(), ':') > 1)) return 0;
  if (h[0] == '[' && h.find(']') > c) return 0;
  int p = std::atoi(h.c_str() + c + 1);
  return p > 0 && p < 65536 ? p : 0;
}

bool startsWith(const std::string& s, const char* p) { return s.rfind(p, 0) == 0; }

// Virtual/tunnel adapters whose address phones cannot reach (Docker, VPN, VM, Apple peer links).
bool virtualName(const std::string& name) {
  auto n = lower(name);
  for (auto p : {"docker", "br-", "veth", "bridge", "utun", "tun", "tap", "vethernet", "vmnet", "vboxnet", "virtualbox", "vmware", "tailscale", "zt", "awdl", "llw", "anpi", "ham", "wg", "hyper-v", "wsl"})
    if (n.find(p) != std::string::npos) return true;
  return false;
}

// Lower is better; -1 = not usable.
int rank(const NetIf& i) {
  if (!i.up || i.loopback || i.ipv4.empty()) return -1;
  if (startsWith(i.ipv4, "127.") || startsWith(i.ipv4, "169.254.") || i.ipv4 == "0.0.0.0") return -1;
  if (virtualName(i.name)) return -1;
  int r;
  if (startsWith(i.ipv4, "192.168.")) r = 0;
  else if (startsWith(i.ipv4, "10.")) r = 10;
  else if (startsWith(i.ipv4, "172.")) {
    int second = std::atoi(i.ipv4.c_str() + 4);
    r = (second >= 16 && second <= 31) ? 20 : 40;
  } else r = 30;  // public address
  auto n = lower(i.name);
  bool physical = startsWith(n, "en") || startsWith(n, "eth") || startsWith(n, "wl") || n.find("wi-fi") != std::string::npos || n.find("ethernet") != std::string::npos;
  return r + (physical ? 0 : 5);
}

}  // namespace

bool isLoopbackHost(const std::string& host) {
  auto h = lower(hostOnly(host));
  return h.empty() || h == "localhost" || startsWith(h, "127.") || h == "::1" || h == "0.0.0.0" || h == "::";
}

std::string pickLanIp(const std::vector<NetIf>& ifs) {
  const NetIf* best = nullptr;
  int bestRank = 0;
  for (auto& i : ifs) {
    int r = rank(i);
    if (r < 0) continue;
    if (!best || r < bestRank) { best = &i; bestRank = r; }
  }
  return best ? best->ipv4 : "";
}

OriginResult chooseOrigin(const OriginInput& in) {
  OriginResult out;
  if (!in.appUrl.empty()) {
    out.origin = in.appUrl;
    while (!out.origin.empty() && out.origin.back() == '/') out.origin.pop_back();
    out.source = "APP_URL";
    return out;
  }
  auto proto = in.proto.empty() ? std::string("http") : in.proto;
  if (!isLoopbackHost(in.host)) {
    out.origin = proto + "://" + in.host;
    out.source = "request";
    return out;
  }
  if (!in.inDocker) {
    auto ip = pickLanIp(in.ifs);
    if (!ip.empty()) {
      int port = hostPort(in.host);
      if (!port) port = in.serverPort;
      out.origin = "http://" + ip + ":" + std::to_string(port);
      out.source = "lan-auto";
      return out;
    }
  }
  out.origin = proto + "://" + (in.host.empty() ? "localhost:" + std::to_string(in.serverPort) : in.host);
  out.source = "loopback";
  out.warning = true;
  return out;
}

bool inDocker() {
  auto v = std::getenv("HOTPOT_IN_DOCKER");
  if (v && std::string(v) == "1") return true;
  std::error_code ec;
  return std::filesystem::exists("/.dockerenv", ec);
}

std::vector<NetIf> listInterfaces() {
  std::vector<NetIf> out;
#ifdef _WIN32
  ULONG size = 16 * 1024;
  std::vector<unsigned char> buf;
  ULONG rc = ERROR_BUFFER_OVERFLOW;
  for (int tries = 0; tries < 3 && rc == ERROR_BUFFER_OVERFLOW; ++tries) {
    buf.resize(size);
    rc = GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER,
                              nullptr, reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buf.data()), &size);
  }
  if (rc != NO_ERROR) return out;
  for (auto a = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buf.data()); a; a = a->Next) {
    std::string name;
    if (a->FriendlyName) {
      int n = WideCharToMultiByte(CP_UTF8, 0, a->FriendlyName, -1, nullptr, 0, nullptr, nullptr);
      if (n > 1) {
        name.resize(static_cast<size_t>(n - 1));
        WideCharToMultiByte(CP_UTF8, 0, a->FriendlyName, -1, name.data(), n, nullptr, nullptr);
      }
    }
    for (auto u = a->FirstUnicastAddress; u; u = u->Next) {
      if (u->Address.lpSockaddr->sa_family != AF_INET) continue;
      char ip[INET_ADDRSTRLEN] = {0};
      auto sin = reinterpret_cast<sockaddr_in*>(u->Address.lpSockaddr);
      inet_ntop(AF_INET, &sin->sin_addr, ip, sizeof ip);
      out.push_back({name, ip, a->OperStatus == IfOperStatusUp, a->IfType == IF_TYPE_SOFTWARE_LOOPBACK});
    }
  }
#else
  ifaddrs* list = nullptr;
  if (getifaddrs(&list) != 0) return out;
  for (auto i = list; i; i = i->ifa_next) {
    if (!i->ifa_addr || i->ifa_addr->sa_family != AF_INET) continue;
    char ip[INET_ADDRSTRLEN] = {0};
    inet_ntop(AF_INET, &reinterpret_cast<sockaddr_in*>(i->ifa_addr)->sin_addr, ip, sizeof ip);
    out.push_back({i->ifa_name ? i->ifa_name : "", ip, (i->ifa_flags & IFF_UP) && (i->ifa_flags & IFF_RUNNING), (i->ifa_flags & IFF_LOOPBACK) != 0});
  }
  freeifaddrs(list);
#endif
  return out;
}

}  // namespace hb

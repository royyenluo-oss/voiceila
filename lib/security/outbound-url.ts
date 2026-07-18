import { lookup as dnsLookup, type LookupAddress } from "node:dns/promises";
import { isIP } from "node:net";

export type OutboundUrlPolicy = {
  service: string;
  allowedHosts: readonly string[];
  /** 允许 http: 和私有地址（仅限本地 PaddleOCR 等受控场景） */
  allowPrivate?: boolean;
};

export type DnsResolver = (host: string) => Promise<LookupAddress[]>;

const DEFAULT_RESOLVER: DnsResolver = (host) =>
  dnsLookup(host, { all: true, verbatim: true });

/**
 * 校验外部 URL 是否安全访问：
 * - 只允许 HTTPS（allowPrivate 时允许 HTTP）
 * - 拒绝 URL 内嵌凭据
 * - 主机必须在白名单中
 * - 拒绝私有/环回/链路本地/元数据 IP
 * - DNS 解析结果不得包含私有地址
 */
export async function assertAllowedOutboundUrl(
  rawUrl: string,
  policy: OutboundUrlPolicy,
  resolver: DnsResolver = DEFAULT_RESOLVER
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL for ${policy.service}`);
  }

  if (url.protocol !== "https:" && !(policy.allowPrivate && url.protocol === "http:")) {
    throw new Error(`Disallowed protocol ${url.protocol} for ${policy.service}`);
  }

  if (url.username || url.password) {
    throw new Error(`URL credentials not allowed for ${policy.service}`);
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (!policy.allowPrivate) {
    if (host === "localhost" || host.endsWith(".localhost")) {
      throw new Error(`Localhost blocked for ${policy.service}`);
    }
  }

  if (!policy.allowedHosts.includes(host)) {
    throw new Error(`Host ${host} not in allowlist for ${policy.service}`);
  }

  if (policy.allowPrivate) {
    return url;
  }

  const ipVersion = isIP(host);
  if (ipVersion > 0) {
    if (isPrivateIp(host, ipVersion)) {
      throw new Error(`Private/metadata IP ${host} blocked for ${policy.service}`);
    }
    return url;
  }

  let addresses: LookupAddress[];
  try {
    addresses = await resolver(host);
  } catch {
    throw new Error(`DNS resolution failed for ${host} (${policy.service})`);
  }

  if (addresses.length === 0) {
    throw new Error(`No DNS records for ${host} (${policy.service})`);
  }

  for (const addr of addresses) {
    const v = addr.family === 6 ? 6 : 4;
    if (isPrivateIp(addr.address, v)) {
      throw new Error(
        `DNS resolved to private address ${addr.address} for ${host} (${policy.service})`
      );
    }
  }

  return url;
}

/**
 * 安全外部 fetch：先校验 URL，再以 redirect: "error" 发起请求。
 */
export async function safeOutboundFetch(
  rawUrl: string,
  init: RequestInit,
  policy: OutboundUrlPolicy,
  resolver?: DnsResolver
): Promise<Response> {
  await assertAllowedOutboundUrl(rawUrl, policy, resolver);
  return fetch(rawUrl, { ...init, redirect: "error" });
}

function isPrivateIp(ip: string, version: number): boolean {
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return false;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 127) return true; // loopback
  if (a === 10) return true; // private 10/8
  if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16/12
  if (a === 192 && b === 168) return true; // private 192.168/16
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 0) return true; // 0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1") return true; // loopback
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
    return true; // link-local fe80::/10
  }
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA fc00::/7
  const v4Mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
  return false;
}

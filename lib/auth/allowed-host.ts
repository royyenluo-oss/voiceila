import { NextResponse, type NextRequest } from "next/server";

/** 允许对外提供服务的 Host（小写，可含端口如 localhost:3000） */
const DEFAULT_ALLOWED_HOSTS = [
  "www.zhihongxuan.com",
  "zhihongxuan.com",
  "www.voiceila.com",
  "voiceila.com",
  "localhost:3000",
  "127.0.0.1:3000",
  "localhost",
  "127.0.0.1",
] as const;

function extraHostsFromEnv(): string[] {
  const raw = process.env.VOICEILA_ALLOWED_HOSTS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function buildAllowedSet(): Set<string> {
  const set = new Set<string>([...DEFAULT_ALLOWED_HOSTS, ...extraHostsFromEnv()]);
  return set;
}

let cached: Set<string> | null = null;

function allowedHosts(): Set<string> {
  if (!cached) cached = buildAllowedSet();
  return cached;
}

/** 读取请求 Host（优先 X-Forwarded-Host，与 Nginx 反代一致） */
export function getRequestHost(req: Request | NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-host");
  const raw = (forwarded?.split(",")[0]?.trim() || req.headers.get("host") || "").toLowerCase();
  return raw;
}

export function isAllowedHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (!h) return false;
  if (allowedHosts().has(h)) return true;
  /* 无端口时尝试匹配（浏览器 Host 通常不带端口） */
  const withoutPort = h.replace(/:\d+$/, "");
  return allowedHosts().has(withoutPort);
}

/** 校验 Origin / Referer，防止第三方站点跨域调用短信等接口 */
export function isAllowedRequestOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return isAllowedHost(new URL(origin).host);
    } catch {
      return false;
    }
  }
  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return isAllowedHost(new URL(referer).host);
    } catch {
      return false;
    }
  }
  /* 生产环境要求浏览器请求携带 Origin 或 Referer */
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return true;
}

export function hostForbiddenResponse(): NextResponse {
  return NextResponse.json({ message: "Forbidden" }, { status: 403 });
}

export function pageHostForbiddenResponse(): NextResponse {
  return new NextResponse("Forbidden: unrecognized host", {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** 敏感接口：Host + Origin/Referer 双重校验 */
export function rejectUntrustedOrigin(req: Request): NextResponse | null {
  if (!isAllowedRequestOrigin(req)) {
    return hostForbiddenResponse();
  }
  return null;
}

export function rejectDisallowedHost(req: Request | NextRequest): NextResponse | null {
  if (!isAllowedHost(getRequestHost(req))) {
    return hostForbiddenResponse();
  }
  return null;
}

import { unwrapRedirectUriInput } from "@/lib/auth/wechat-redirect";

type OriginRequest = {
  headers: { get(name: string): string | null };
  nextUrl?: { protocol: string };
};

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().split(":")[0];
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
}

/** 对外站点 Origin（反代后勿用 127.0.0.1 / localhost） */
export function resolvePublicOrigin(request?: OriginRequest): string {
  if (request) {
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.trim();
    if (host && !isLocalHost(host)) {
      const proto =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
        (request.nextUrl?.protocol === "https:" ? "https" : "http");
      return `${proto}://${host}`;
    }
  }

  const redirectUri = process.env.WECHAT_OPEN_REDIRECT_URI?.trim();
  if (redirectUri && redirectUri.toLowerCase() !== "auto") {
    try {
      const u = new URL(unwrapRedirectUriInput(redirectUri));
      return `${u.protocol}//${u.host}`;
    } catch {
      /* ignore */
    }
  }

  const site = process.env.VOICEILA_PUBLIC_ORIGIN?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site) return site.replace(/\/$/, "");

  return "http://localhost:3000";
}

export function resolvePublicUrl(request: OriginRequest | undefined, pathname: string): URL {
  const base = resolvePublicOrigin(request);
  return new URL(pathname.startsWith("/") ? pathname : `/${pathname}`, base);
}

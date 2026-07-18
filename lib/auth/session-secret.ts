const DEV_FALLBACK = "voiceila-dev-insecure-change-me";

/** 会话 HMAC 密钥；生产必须显式配置 VOICEILA_SESSION_SECRET */
export function getSessionSecret(): string {
  const explicit = process.env.VOICEILA_SESSION_SECRET?.trim();
  if (explicit) return explicit;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "生产环境必须设置 VOICEILA_SESSION_SECRET（随机长字符串，勿使用 DATABASE_URL）"
    );
  }

  return DEV_FALLBACK;
}

export function collectProductionSecurityIssues(): string[] {
  if (process.env.NODE_ENV !== "production") return [];

  const issues: string[] = [];

  if (!process.env.VOICEILA_SESSION_SECRET?.trim()) {
    issues.push("缺少 VOICEILA_SESSION_SECRET");
  }
  if (process.env.NEXT_PUBLIC_ENABLE_MAGIC_LOGIN === "1") {
    issues.push("NEXT_PUBLIC_ENABLE_MAGIC_LOGIN=1（免短信后门）");
  }
  if (process.env.VOICEILA_ALLOW_DEV_LOGIN === "1") {
    issues.push("VOICEILA_ALLOW_DEV_LOGIN=1（开发扫码登录）");
  }
  if (process.env.VOICEILA_SMS_DEBUG === "1") {
    issues.push("VOICEILA_SMS_DEBUG=1（短信验证码泄露到响应）");
  }
  if ((process.env.DATABASE_URL ?? "").includes("@127.0.0.1") === false &&
      (process.env.DATABASE_URL ?? "").includes("postgres:") &&
      !(process.env.DATABASE_URL ?? "").includes("voiceila_app")) {
    issues.push("DATABASE_URL 仍使用 postgres 超级用户（建议 voiceila_app）");
  }

  return issues;
}

/**
 * 生产环境安全配置断言：任何配置问题都必须导致启动失败（fail-closed）。
 * 在 instrumentation.ts 的 Node 运行时调用，异常会中止 Next.js 启动。
 */
export function assertProductionSecurityConfiguration(): void {
  const issues = collectProductionSecurityIssues();
  if (issues.length > 0) {
    throw new Error(`Production security configuration invalid: ${issues.join("; ")}`);
  }
}

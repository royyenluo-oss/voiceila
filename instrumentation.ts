export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { assertProductionSecurityConfiguration } = await import("@/lib/auth/session-secret");
  // fail-closed: 生产环境配置不合规时抛异常，中止启动
  assertProductionSecurityConfiguration();
}

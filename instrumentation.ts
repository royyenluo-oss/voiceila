export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { collectProductionSecurityIssues } = await import("@/lib/auth/session-secret");
  const issues = collectProductionSecurityIssues();
  if (issues.length > 0) {
    console.error(
      `[voiceila] 生产安全配置未通过（${issues.length} 项）: ${issues.join("；")}`
    );
  }
}

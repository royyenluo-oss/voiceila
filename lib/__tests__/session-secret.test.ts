import { describe, expect, it, vi, afterEach } from "vitest";
import { assertProductionSecurityConfiguration } from "@/lib/auth/session-secret";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("assertProductionSecurityConfiguration (Task 2)", () => {
  it("throws when production uses no explicit session secret", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_DATA_ENV", "production");
    vi.stubEnv("VOICEILA_SESSION_SECRET", "");
    vi.stubEnv("NEXT_PUBLIC_ENABLE_MAGIC_LOGIN", "");
    vi.stubEnv("VOICEILA_ALLOW_DEV_LOGIN", "");
    vi.stubEnv("VOICEILA_SMS_DEBUG", "");
    vi.stubEnv("DATABASE_URL", "");
    expect(() => assertProductionSecurityConfiguration()).toThrow(/VOICEILA_SESSION_SECRET/);
  });

  it("allows an explicit 48-character production secret", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_DATA_ENV", "production");
    vi.stubEnv("VOICEILA_SESSION_SECRET", "x".repeat(48));
    vi.stubEnv("NEXT_PUBLIC_ENABLE_MAGIC_LOGIN", "");
    vi.stubEnv("VOICEILA_ALLOW_DEV_LOGIN", "");
    vi.stubEnv("VOICEILA_SMS_DEBUG", "");
    vi.stubEnv("DATABASE_URL", "");
    expect(() => assertProductionSecurityConfiguration()).not.toThrow();
  });

  it("does not throw in non-production environment", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_DATA_ENV", "test");
    vi.stubEnv("VOICEILA_SESSION_SECRET", "");
    expect(() => assertProductionSecurityConfiguration()).not.toThrow();
  });

  it("reports magic login backdoor in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_DATA_ENV", "production");
    vi.stubEnv("VOICEILA_SESSION_SECRET", "x".repeat(48));
    vi.stubEnv("NEXT_PUBLIC_ENABLE_MAGIC_LOGIN", "1");
    vi.stubEnv("VOICEILA_ALLOW_DEV_LOGIN", "");
    vi.stubEnv("VOICEILA_SMS_DEBUG", "");
    vi.stubEnv("DATABASE_URL", "");
    expect(() => assertProductionSecurityConfiguration()).toThrow(/MAGIC_LOGIN/);
  });
});

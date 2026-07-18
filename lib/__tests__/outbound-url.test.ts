import { describe, expect, it, vi, beforeEach } from "vitest";
import type { LookupAddress } from "node:dns/promises";
import {
  assertAllowedOutboundUrl,
  safeOutboundFetch,
  type OutboundUrlPolicy,
  type DnsResolver,
} from "@/lib/security/outbound-url";

const AI_POLICY: OutboundUrlPolicy = {
  service: "ai",
  allowedHosts: [
    "aip.baidubce.com",
    "ocr-api.cn-hangzhou.aliyuncs.com",
    "ark.cn-beijing.volces.com",
    "dashscope.aliyuncs.com",
    "api.deepseek.com",
    "tsn.baidu.com",
    "vop.baidu.com",
  ],
};

const PADDLE_POLICY: OutboundUrlPolicy = {
  service: "paddle-ocr",
  allowedHosts: ["127.0.0.1", "localhost"],
  allowPrivate: true,
};

function fakeResolver(...addresses: LookupAddress[]): DnsResolver {
  return async () => addresses;
}

function publicResolver(): DnsResolver {
  return fakeResolver({ address: "203.0.113.1", family: 4 });
}

function neverResolve(): DnsResolver {
  return async () => {
    throw new Error("should not resolve");
  };
}

describe("assertAllowedOutboundUrl (Task 3)", () => {
  it("allows HTTPS allowlisted host with public DNS", async () => {
    await expect(
      assertAllowedOutboundUrl("https://dashscope.aliyuncs.com/v1", AI_POLICY, publicResolver())
    ).resolves.toMatchObject({ protocol: "https:" });
  });

  it("allows HTTP when allowPrivate is set (PaddleOCR)", async () => {
    await expect(
      assertAllowedOutboundUrl("http://127.0.0.1:8000/api/ocr", PADDLE_POLICY, neverResolve())
    ).resolves.toMatchObject({ protocol: "http:" });
  });

  it("rejects file: protocol", async () => {
    await expect(
      assertAllowedOutboundUrl("file:///etc/passwd", AI_POLICY, neverResolve())
    ).rejects.toThrow(/protocol/i);
  });

  it("rejects gopher: protocol", async () => {
    await expect(
      assertAllowedOutboundUrl("gopher://127.0.0.1:6379/_INFO", AI_POLICY, neverResolve())
    ).rejects.toThrow(/protocol/i);
  });

  it("rejects URL with embedded credentials", async () => {
    await expect(
      assertAllowedOutboundUrl("https://user:pass@dashscope.aliyuncs.com/v1", AI_POLICY, publicResolver())
    ).rejects.toThrow(/credential/i);
  });

  it("rejects localhost without allowPrivate", async () => {
    await expect(
      assertAllowedOutboundUrl("https://localhost/v1", AI_POLICY, neverResolve())
    ).rejects.toThrow(/localhost/i);
  });

  it("rejects 127.0.0.1 IP literal without allowPrivate", async () => {
    await expect(
      assertAllowedOutboundUrl("https://127.0.0.1/v1", {
        service: "test",
        allowedHosts: ["127.0.0.1"],
      }, neverResolve())
    ).rejects.toThrow(/private|metadata/i);
  });

  it("rejects cloud metadata 169.254.169.254", async () => {
    await expect(
      assertAllowedOutboundUrl("https://169.254.169.254/latest/meta-data/", {
        service: "test",
        allowedHosts: ["169.254.169.254"],
      }, neverResolve())
    ).rejects.toThrow(/private|metadata/i);
  });

  it("rejects private 10.x range", async () => {
    await expect(
      assertAllowedOutboundUrl("https://10.0.0.1/admin", {
        service: "test",
        allowedHosts: ["10.0.0.1"],
      }, neverResolve())
    ).rejects.toThrow(/private|metadata/i);
  });

  it("rejects private 192.168.x range", async () => {
    await expect(
      assertAllowedOutboundUrl("https://192.168.1.1/admin", {
        service: "test",
        allowedHosts: ["192.168.1.1"],
      }, neverResolve())
    ).rejects.toThrow(/private|metadata/i);
  });

  it("rejects IPv6 loopback ::1", async () => {
    await expect(
      assertAllowedOutboundUrl("https://[::1]/v1", {
        service: "test",
        allowedHosts: ["::1"],
      }, neverResolve())
    ).rejects.toThrow(/private|metadata/i);
  });

  it("rejects DNS resolution to private address", async () => {
    const resolver = fakeResolver({ address: "10.0.0.5", family: 4 });
    await expect(
      assertAllowedOutboundUrl("https://dashscope.aliyuncs.com/v1", AI_POLICY, resolver)
    ).rejects.toThrow(/private/i);
  });

  it("rejects DNS resolution to metadata address", async () => {
    const resolver = fakeResolver({ address: "169.254.169.254", family: 4 });
    await expect(
      assertAllowedOutboundUrl("https://dashscope.aliyuncs.com/v1", AI_POLICY, resolver)
    ).rejects.toThrow(/private/i);
  });

  it("rejects non-allowlisted domain", async () => {
    await expect(
      assertAllowedOutboundUrl("https://attacker.com/steal", AI_POLICY, neverResolve())
    ).rejects.toThrow(/allowlist/i);
  });

  it("accepts DNS resolution to public address", async () => {
    const resolver = fakeResolver({ address: "203.0.113.1", family: 4 });
    await expect(
      assertAllowedOutboundUrl("https://dashscope.aliyuncs.com/v1", AI_POLICY, resolver)
    ).resolves.toMatchObject({ protocol: "https:" });
  });
});

describe("safeOutboundFetch (Task 3)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("ok")));
  });

  it("uses redirect: error", async () => {
    await safeOutboundFetch(
      "https://dashscope.aliyuncs.com/v1",
      { method: "POST" },
      AI_POLICY,
      publicResolver()
    );
    expect(fetch).toHaveBeenCalledWith(
      "https://dashscope.aliyuncs.com/v1",
      expect.objectContaining({ redirect: "error" })
    );
  });

  it("does not fetch when URL is blocked", async () => {
    await expect(
      safeOutboundFetch("file:///etc/passwd", {}, AI_POLICY, neverResolve())
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});

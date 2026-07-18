import { describe, expect, it } from "vitest";
import { encryptString, decryptString } from "@/lib/platform/crypto";

describe("envelope encryption (P3.9)", () => {
  it("encrypts and decrypts round-trip", () => {
    const plaintext = "sk-abc123-secret-api-key";
    const encrypted = encryptString(plaintext);
    expect(encrypted.ct).not.toBe(plaintext);
    expect(encrypted.v).toBeTruthy();
    expect(encrypted.iv).toBeTruthy();
    const decrypted = decryptString(encrypted);
    expect(decrypted).toBe(plaintext);
  });

  it("produces different ciphertext for same plaintext (random IV)", () => {
    const a = encryptString("same-secret");
    const b = encryptString("same-secret");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
    expect(decryptString(a)).toBe("same-secret");
    expect(decryptString(b)).toBe("same-secret");
  });

  it("handles unicode and long strings", () => {
    const text = "身份证号：310101199001011234；姓名：张三🎉".repeat(10);
    const encrypted = encryptString(text);
    expect(decryptString(encrypted)).toBe(text);
  });
});

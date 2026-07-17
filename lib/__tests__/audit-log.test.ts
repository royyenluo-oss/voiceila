import { describe, expect, it, vi } from "vitest";
import { writeAuditLog } from "@/lib/platform/audit-log";

describe("writeAuditLog", () => {
  it("only inserts, does not prune on each write", async () => {
    const queries: string[] = [];
    const pool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql.trim());
        return { rows: [] };
      }),
    };

    await writeAuditLog(pool as never, {
      category: "merchant",
      action: "test",
      message: "hello",
    });

    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(/^INSERT INTO platform_audit_logs/i);
    expect(queries.some((q) => q.startsWith("DELETE"))).toBe(false);
  });
});

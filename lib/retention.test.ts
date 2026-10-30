import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSql } from "@/db/client";
import { purgeExpiredLogs } from "@/lib/retention";

vi.mock("@/db/client", () => ({
  getSql: vi.fn(),
}));

const mockedGetSql = vi.mocked(getSql);

describe("log retention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("purges only expired diagnostic errors and preserves audit evidence", async () => {
    const sql = vi.fn().mockResolvedValue([{ id: "error-1" }, { id: "error-2" }]);
    mockedGetSql.mockReturnValue(sql as unknown as ReturnType<typeof getSql>);

    const result = await purgeExpiredLogs();

    expect(result).toEqual({
      errorsRemoved: 2,
      auditsRemoved: 0,
      failures: [],
    });
    expect(sql).toHaveBeenCalledTimes(1);
    expect(String(sql.mock.calls[0][0].join(" "))).toContain("30 days");
    expect(String(sql.mock.calls[0][0].join(" "))).toContain("DELETE FROM error_logs");
  });

  it("reports failure when diagnostic error retention fails", async () => {
    const sql = vi.fn().mockRejectedValue(new Error("error_logs unavailable"));
    mockedGetSql.mockReturnValue(sql as unknown as ReturnType<typeof getSql>);

    const result = await purgeExpiredLogs();

    expect(result.errorsRemoved).toBe(0);
    expect(result.auditsRemoved).toBe(0);
    expect(result.failures).toEqual([
      { table: "error_logs", message: "error_logs unavailable" },
    ]);
  });

  it("never issues a delete against audit or financial evidence tables", async () => {
    const sql = vi.fn().mockResolvedValue([]);
    mockedGetSql.mockReturnValue(sql as unknown as ReturnType<typeof getSql>);

    await purgeExpiredLogs();

    expect(sql).toHaveBeenCalledTimes(1);
    const statement = String(sql.mock.calls[0][0].join(" ")).toLowerCase();
    expect(statement).not.toContain("audit_log");
    expect(statement).not.toContain("moderation_logs");
    expect(statement).not.toContain("bookings");
    expect(statement).not.toContain("leads");
    expect(statement).not.toContain("utr_ledger");
  });
});

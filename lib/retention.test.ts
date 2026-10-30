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

  it("deletes expired rows from both log tables and reports exact counts", async () => {
    const sql = vi.fn()
      .mockResolvedValueOnce([{ id: "error-1" }, { id: "error-2" }])
      .mockResolvedValueOnce([{ id: "audit-1" }]);
    mockedGetSql.mockReturnValue(sql as unknown as ReturnType<typeof getSql>);

    const result = await purgeExpiredLogs();

    expect(result).toEqual({
      errorsRemoved: 2,
      auditsRemoved: 1,
      failures: [],
    });
    expect(sql).toHaveBeenCalledTimes(2);
    expect(String(sql.mock.calls[0][0].join(" "))).toContain("30 days");
    expect(String(sql.mock.calls[1][0].join(" "))).toContain("365 days");
  });

  it("reports partial failures instead of claiming a successful purge", async () => {
    const sql = vi.fn()
      .mockRejectedValueOnce(new Error("error_logs unavailable"))
      .mockResolvedValueOnce([{ id: "audit-1" }]);
    mockedGetSql.mockReturnValue(sql as unknown as ReturnType<typeof getSql>);

    const result = await purgeExpiredLogs();

    expect(result.errorsRemoved).toBe(0);
    expect(result.auditsRemoved).toBe(1);
    expect(result.failures).toEqual([
      { table: "error_logs", message: "error_logs unavailable" },
    ]);
  });

  it("reports failures independently for both log tables", async () => {
    const sql = vi.fn()
      .mockRejectedValueOnce(new Error("error_logs unavailable"))
      .mockRejectedValueOnce(new Error("audit_log unavailable"));
    mockedGetSql.mockReturnValue(sql as unknown as ReturnType<typeof getSql>);

    const result = await purgeExpiredLogs();

    expect(result.errorsRemoved).toBe(0);
    expect(result.auditsRemoved).toBe(0);
    expect(result.failures.map((failure) => failure.table)).toEqual([
      "error_logs",
      "audit_log",
    ]);
  });
});

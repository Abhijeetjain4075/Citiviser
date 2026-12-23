import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  authorizeAdmin: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/adminAuthorization", () => ({ authorizeAdmin: mocks.authorizeAdmin }));
vi.mock("@/lib/audit", () => ({ auditTx: vi.fn(), auditMandatory: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb, dbAtomic: mocks.dbAtomic }));
vi.mock("@/db/schema", () => ({
  venues: { createdAt: "venues.createdAt", deletedAt: "venues.deletedAt" },
  bookings: { createdAt: "bookings.createdAt", deletedAt: "bookings.deletedAt" },
  blogs: { createdAt: "blogs.createdAt", deletedAt: "blogs.deletedAt" },
}));
vi.mock("@/db/repo/blogs", () => ({ createBlog: vi.fn(), hardDeleteBlog: vi.fn() }));
vi.mock("@/db/repo/venues", () => ({ createVenue: vi.fn(), updateVenue: vi.fn(), hardDeleteVenue: vi.fn() }));

import AdminDashboard from "./page";

describe("default admin dashboard authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides the dashboard and reads no admin data for an unauthorized caller", async () => {
    mocks.authorizeAdmin.mockRejectedValue(new Error("Admin access required"));

    await expect(AdminDashboard()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.authorizeAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.authorizeAdmin).toHaveBeenCalledWith({ risk: "read" });
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("does not silently render admin data when profile synchronization fails", async () => {
    mocks.authorizeAdmin.mockRejectedValue(new Error("PROFILE_SYNC_UNAVAILABLE"));

    await expect(AdminDashboard()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("reports a database failure instead of rendering empty arrays (F-049)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.authorizeAdmin.mockResolvedValue({
      caller: { uid: "admin-1", email: "admin@example.test" },
      risk: "read",
      assuranceLevel: "aal1",
      mfaEnforced: false,
    });
    mocks.getDb.mockImplementation(() => {
      throw new Error("database unavailable");
    });

    await expect(AdminDashboard()).rejects.toThrow(/admin data is temporarily unavailable/i);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

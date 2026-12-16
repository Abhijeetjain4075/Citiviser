import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getDb: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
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
    mocks.requireAdmin.mockRejectedValue(new Error("Admin access required"));

    await expect(AdminDashboard()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.requireAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("does not silently render admin data when profile synchronization fails", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("PROFILE_SYNC_UNAVAILABLE"));

    await expect(AdminDashboard()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

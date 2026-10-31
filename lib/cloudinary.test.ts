import { describe, expect, it } from "vitest";
import { parseCloudinarySecureUrl } from "@/lib/cloudinary";

describe("parseCloudinarySecureUrl", () => {
  it("accepts a canonical HTTPS URL for the configured cloud", () => {
    expect(parseCloudinarySecureUrl(JSON.stringify({
      secure_url: "https://res.cloudinary.com/demo/image/upload/v1/venue.jpg",
    }), "demo")).toBe("https://res.cloudinary.com/demo/image/upload/v1/venue.jpg");
  });

  it.each([
    ["invalid JSON", "{not-json", "demo"],
    ["non-object JSON", "[]", "demo"],
    ["missing secure_url", "{}", "demo"],
    ["HTTP URL", JSON.stringify({ secure_url: "http://res.cloudinary.com/demo/image/upload/v1/venue.jpg" }), "demo"],
    ["foreign host", JSON.stringify({ secure_url: "https://example.com/demo/image/upload/v1/venue.jpg" }), "demo"],
    ["different cloud", JSON.stringify({ secure_url: "https://res.cloudinary.com/other/image/upload/v1/venue.jpg" }), "demo"],
    ["different resource type", JSON.stringify({ secure_url: "https://res.cloudinary.com/demo/raw/upload/v1/venue.jpg" }), "demo"],
    ["credentials in URL", JSON.stringify({ secure_url: "https://user:pass@res.cloudinary.com/demo/image/upload/v1/venue.jpg" }), "demo"],
  ])("rejects %s", (_case, response, cloudName) => {
    expect(() => parseCloudinarySecureUrl(response, cloudName)).toThrow();
  });

  it.each(["demo.example.com", "", undefined])("rejects an invalid configured cloud name", (cloudName) => {
    expect(() => parseCloudinarySecureUrl("{}", cloudName)).toThrow();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("axios", () => ({ default: { get: vi.fn() } }));

import axios from "axios";
import { lookup } from "node:dns/promises";
import { isPublicIpAddress, safeFetchHtml, safeScrapeUrl } from "@/lib/safeUrl";

const mockedLookup = vi.mocked(lookup);
const mockedGet = vi.mocked(axios.get);

describe("safeScrapeUrl", () => {
  it.each([
    "http://127.0.0.1/",
    "http://127.255.255.255/",
    "http://127.1/",
    "http://2130706433/",
    "http://10.0.0.1/",
    "http://172.16.0.1/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://100.64.0.1/",
    "http://0.1.2.3/",
    "http://192.0.2.1/",
    "http://198.18.0.1/",
    "http://224.0.0.1/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:169.254.169.254]/",
    "http://[fd00::1]/",
    "http://[fe80::1]/",
    "http://metadata.google.internal/",
    "http://foo.localhost/",
    "http://user:pass@example.com/",
  ])("rejects unsafe URL %s", (url) => {
    expect(safeScrapeUrl(url).ok).toBe(false);
  });

  it.each(["8.8.8.8", "1.1.1.1", "2001:4860:4860::8888"]) (
    "accepts public unicast IP %s",
    (address) => expect(isPublicIpAddress(address)).toBe(true),
  );

  it.each(["127.0.0.1", "169.254.169.254", "192.0.2.1", "::1", "::ffff:10.0.0.1", "2001:db8::1"]) (
    "rejects non-public address %s",
    (address) => expect(isPublicIpAddress(address)).toBe(false),
  );

  it("upgrades HTTP to HTTPS and accepts a normal public hostname", () => {
    const result = safeScrapeUrl("http://example.com/path");
    expect(result).toEqual({ ok: true, url: "https://example.com/path" });
  });
});

describe("safeFetchHtml", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("does not request a host whose DNS answer is private", async () => {
    mockedLookup.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }] as any);

    await expect(safeFetchHtml("https://attacker.com")).rejects.toThrow(/non-public IP/);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("rejects a mixed public/private DNS answer set to prevent rebinding", async () => {
    mockedLookup.mockResolvedValueOnce([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ] as any);

    await expect(safeFetchHtml("https://attacker.com")).rejects.toThrow(/non-public IP/);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("revalidates a redirect before issuing a second request", async () => {
    mockedLookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }] as any);
    mockedGet.mockResolvedValueOnce({
      status: 302,
      headers: { location: "http://127.0.0.1/admin" },
      data: "",
    } as any);

    await expect(safeFetchHtml("https://public.com/redirect")).rejects.toThrow(/Unsafe scrape URL/);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it("pins the HTTPS socket lookup to the checked public address", async () => {
    mockedLookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }] as any);
    mockedGet.mockResolvedValueOnce({
      status: 200,
      headers: { "content-type": "text/html" },
      data: "<html>ok</html>",
    } as any);

    const result = await safeFetchHtml("https://public.com/page");
    expect(result.data).toBe("<html>ok</html>");
    const config = mockedGet.mock.calls[0][1] as any;
    expect(config.maxRedirects).toBe(0);
    expect(config.proxy).toBe(false);

    const pinnedLookup = config.httpsAgent.options.lookup;
    const address = await new Promise<string>((resolve, reject) => {
      pinnedLookup("public.com", { family: 4 }, (error: Error | null, value: string) => {
        if (error) reject(error);
        else resolve(value);
      });
    });
    expect(address).toBe("93.184.216.34");
  });
});

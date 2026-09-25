import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// TEMPORARY diagnostic (P47): pinpoints the /blog/[slug] prod 500 by
// exercising each stage of the detail pipeline in isolation and reporting
// shapes (never content). REMOVE after diagnosis.
export async function GET(req: Request) {
  const out: Record<string, unknown> = {};
  const url = new URL(req.url);
  const slug = url.searchParams.get("slug") || "bhopal-conference-rooms-monsoon-guide-h4nf";
  try {
    const { sanitizeHtmlUniversal } = await import("@/lib/sanitizeShared");
    out.sanitize = sanitizeHtmlUniversal("<p>hi</p><script>x</script>").length;
  } catch (e) {
    out.sanitize = `THROW:${e instanceof Error ? e.message : String(e)}`;
  }
  try {
    const { getBlogBySlug } = await import("@/db/repo/blogs");
    const row = (await getBlogBySlug(slug)) as any;
    out.row = row
      ? {
          keys: Object.keys(row),
          tagsType: Array.isArray(row.tags) ? "array" : typeof row.tags,
          coverType: typeof row.coverImage,
          coverHost: (() => {
            try {
              return new URL(row.coverImage).hostname;
            } catch {
              return "unparseable";
            }
          })(),
          bodyType: typeof row.body,
          bodyLen: typeof row.body === "string" ? row.body.length : -1,
          publishedAtType: typeof row.publishedAt,
          status: row.status,
        }
      : null;
  } catch (e) {
    out.row = `THROW:${e instanceof Error ? e.message : String(e)}`;
  }
  try {
    if (out.row && typeof out.row === "object" && (out.row as any).status) {
      const { generateRankMetadata } = await import("@/lib/rankEngine");
      const md: any = generateRankMetadata({
        title: "t",
        description: "d",
        urlPath: `/blog/${slug}`,
        imagePath: ((out.row as any).coverType === "string" ? undefined : undefined) || "/og-home.jpg",
        type: "article",
        keywords: [],
      });
      out.metadata = typeof md.title !== "undefined" ? "ok" : "empty";
    }
  } catch (e) {
    out.metadata = `THROW:${e instanceof Error ? e.message : String(e)}`;
  }
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}

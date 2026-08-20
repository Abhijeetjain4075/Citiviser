// app/api/debug/blog-render/route.ts
//
// Reproduces the /blog/[slug] page render step-by-step.

import { NextResponse } from "next/server";
import { getBlogBySlug, listPublishedBlogs } from "@/db/repo/blogs";
import { generateGodLevelSchema, generateRankMetadata } from "@/lib/rankEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const out: any = {};
  const url = new URL(req.url);
  const slug = url.searchParams.get("slug") ?? "rooftop-venues-in-ludhiana-during-monsoon-wm1h";

  try {
    const blog: any = await getBlogBySlug(slug);
    if (!blog) { out.err = "blog not found"; return NextResponse.json(out); }
    out.blog = { id: blog?.id, title: blog?.title, hasBody: !!blog?.body, bodyLen: blog?.body ? String(blog.body).length : 0 };

    try {
      const articleSchema = generateGodLevelSchema({
        type: "Article", title: blog.title, description: blog.excerpt || blog.title,
        urlPath: `/blog/${blog.slug}`, imagePath: blog.coverImage,
        authorName: blog.authorName || "Citiviser Editorial",
        datePublished: blog.publishedAt ? new Date(blog.publishedAt).toISOString() : new Date().toISOString(),
        dateModified: blog.updatedAt ? new Date(blog.updatedAt).toISOString() : new Date().toISOString(),
      });
      out.articleSchema = { ok: true, hasType: !!articleSchema?.["@type"] };
    } catch (e: any) { out.articleSchema = { ok: false, err: e?.message }; }

    try {
      const breadcrumbSchema = generateGodLevelSchema({
        type: "Breadcrumb", urlPath: `/blog/${blog.slug}`,
        breadcrumbs: [
          { name: "Home", url: "/" }, { name: "Blog", url: "/blog" },
          { name: blog.category || "Article", url: `/blog?category=${encodeURIComponent(blog.category || "")}` },
          { name: blog.title, url: `/blog/${blog.slug}` }
        ]
      });
      out.breadcrumbSchema = { ok: true, hasType: !!breadcrumbSchema?.["@type"] };
    } catch (e: any) { out.breadcrumbSchema = { ok: false, err: e?.message }; }

    try {
      const rankMeta = generateRankMetadata({
        title: blog.seoTitle || blog.title,
        description: blog.excerpt || blog.title,
        urlPath: `/blog/${blog.slug}`,
        imagePath: blog.coverImage,
        type: "article",
        keywords: [...(blog.tags || []), blog.category || "Event Planning", "Citiviser Verified"],
        publishedTime: blog.publishedAt as string,
        modifiedTime: blog.updatedAt as string,
        authorName: blog.authorName || "Citiviser Editorial",
      });
      out.rankMeta = { ok: true, hasTitle: !!rankMeta?.title };
    } catch (e: any) { out.rankMeta = { ok: false, err: e?.message }; }

    try {
      const recent = await listPublishedBlogs({ limit: 100 });
      out.recent = { ok: true, len: recent.length };
    } catch (e: any) { out.recent = { ok: false, err: e?.message, cause: e?.cause?.message }; }

  } catch (e: any) {
    out.outerErr = e?.message;
  }
  return NextResponse.json(out);
}

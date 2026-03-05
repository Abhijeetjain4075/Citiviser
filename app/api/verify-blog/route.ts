// app/api/verify-blog/route.ts — Groq AI blog verification route
import { NextRequest, NextResponse } from "next/server";
import { verifyBlog }                from "@/lib/groq";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, excerpt, body: articleBody, category } = body;

    if (!title || !articleBody) {
      return NextResponse.json({ error: "Missing title or body" }, { status: 400 });
    }

    const result = await verifyBlog({
      title,
      excerpt: excerpt ?? "",
      body: articleBody,
      category: category ?? "General",
    });
    return NextResponse.json(result);

  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal error" },
      { status: 500 }
    );
  }
}

// app/api/verify-blog/route.ts
import { NextRequest, NextResponse } from "next/server";
import { verifyBlog }                from "@/lib/groq";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Allow Groq enough time to read the whole blog

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { title, excerpt, body: blogBody, category } = body;

    // 1. Strict Input Validation
    if (!title?.trim() || !blogBody?.trim() || !category?.trim()) {
      return NextResponse.json(
        { error: "Title, body, and category are required to verify a blog." },
        { status: 400 }
      );
    }

    // 2. Send to Groq AI for Content Moderation & Scoring
    const aiResult = await verifyBlog({
      title: title.trim(),
      excerpt: excerpt?.trim() || "",
      body: blogBody.trim(),
      category: category.trim(),
    });

    // 3. Return the JSON AI Analysis
    return NextResponse.json(aiResult);

  } catch (error: any) {
    console.error("[Verify Blog API Error]:", error);
    return NextResponse.json(
      { error: error.message || "Failed to verify blog content with AI." },
      { status: 500 }
    );
  }
}


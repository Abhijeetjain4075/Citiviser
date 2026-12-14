"use client";

// ViewPing — counts one article read, once per browser session.
//
// A view counter used to run inside the server render of /blog/[slug]: it read
// request headers (to skip crawlers) and issued a DB UPDATE on every single
// article view. That one write did three harmful things under load:
//   1. it forced the article route to render per request, so no CDN or ISR
//      cache could ever serve it, and every reader paid a full render;
//   2. it made every read a write on the same `blogs` row, so popular
//      articles serialised on that row's lock;
//   3. it turned a read-only page into a database writer, which is the first
//      thing to fall over when traffic spikes.
//
// The count still happens, just after hydration, once per article per tab
// session, through the existing rate-limited server action. Crawlers never run
// this code, so the number it records is closer to real readers than before.

import { useEffect } from "react";
import { incrementBlogViews } from "@/app/actions/blog";

export default function ViewPing({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;
    const key = `citiviser:viewed:${slug}`;
    try {
      // sessionStorage can throw in private mode / when storage is disabled.
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // No session storage: still count, at most once per page load.
    }
    void incrementBlogViews(slug).catch(() => {
      // A counter must never surface an error to the reader.
    });
  }, [slug]);

  return null;
}

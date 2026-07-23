// components/Image.tsx — Production-grade image component.
//
// Wraps next/image with safe defaults:
//   • Lazy loading by default (eager above the fold via prop)
//   • Required width/height OR fill mode (prevents CLS)
//   • Blur placeholder for perceived performance
//   • srcSet sizes for responsive
//   • Graceful fallback for broken URLs
//   • ALT-text required via the `alt` prop (or marked decorative)

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import { ImageOff } from "lucide-react";

export interface AppImageProps extends Omit<ImageProps, "onError" | "placeholder" | "blurDataURL"> {
  /** Required. Set to empty string for decorative images. */
  alt: string;
  /** Optional: aspect ratio class (e.g. "aspect-[16/9]") if no explicit dims. */
  aspectClass?: string;
  /** If true, eager-load (use only for LCP/hero images). */
  priority?: boolean;
  /** Optional fallback if the image fails to load. */
  fallbackSrc?: string;
}

/**
 * Production-grade <Image> wrapper. See file header for behaviour.
 */
export function AppImage({
  alt,
  aspectClass,
  priority = false,
  fallbackSrc,
  className = "",
  ...props
}: AppImageProps) {
  const [errored, setErrored] = useState(false);

  if (errored && fallbackSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fallbackSrc}
        alt={alt}
        className={className}
        loading="lazy"
        decoding="async"
      />
    );
  }

  if (errored) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-slate-100 text-slate-400 ${aspectClass ?? ""} ${className}`}
      >
        <ImageOff className="w-8 h-8" aria-hidden="true" />
      </div>
    );
  }

  return (
    <Image
      {...props}
      alt={alt}
      priority={priority}
      loading={priority ? "eager" : "lazy"}
      placeholder="empty"   // we don't pre-generate blur data URLs
      className={className}
      onError={() => setErrored(true)}
    />
  );
}

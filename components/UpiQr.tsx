"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";

export default function UpiQr({ uri, size = 192 }: { uri: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!uri) {
      setDataUrl(null);
      return;
    }
    QRCode.toDataURL(uri, { width: size, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [uri, size]);
  if (!uri) return null;
  if (!dataUrl) {
    return (
      <div
        className="mx-auto flex items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-500"
        style={{ width: size, height: size }}
        role="status"
      >
        Generating QR…
      </div>
    );
  }
  return (
    <Image
      src={dataUrl}
      alt="Scan to pay via UPI"
      width={size}
      height={size}
      unoptimized
      className="rounded-xl object-contain mx-auto"
    />
  );
}

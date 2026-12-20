"use client";

import { useEffect, useState } from "react";

import { AssetImage } from "@/src/shared/ui/asset-image";

export function ComplaintImage({ source, alt, className }: { source: string | Blob; alt: string; className?: string }) {
  const [preview, setPreview] = useState<{ source: Blob; url: string }>();
  useEffect(() => {
    if (typeof source === "string") return;

    const url = URL.createObjectURL(source);
    setPreview({ source, url });

    return () => URL.revokeObjectURL(url);
  }, [source]);
  const url = typeof source === "string" ? source : preview?.source === source ? preview.url : undefined;

  return url ? <AssetImage src={url} alt={alt} width={640} height={480} className={className} /> : null;
}

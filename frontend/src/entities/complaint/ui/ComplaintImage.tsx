"use client";

import { useEffect, useState } from "react";

import { apiRequest } from "@/src/shared/api/client";
import { AssetImage } from "@/src/shared/ui/asset-image";

export function ComplaintImage({ source, alt, className }: { source: string | Blob; alt: string; className?: string }) {
  const privateImage = typeof source === "string" && (/^\/complaints\/(?:attachments\/[1-9]\d*|[1-9]\d*\/message-photos\/\d+)$/.test(source) || /^\/chats\/[1-9]\d*\/messages\/[1-9]\d*\/photos\/\d+$/.test(source));
  const [preview, setPreview] = useState<{ source: Blob | string; url: string }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (typeof source === "string" && !privateImage) return;

    let active = true;
    let url = "";
    setFailed(false);
    const request = typeof source === "string" ? apiRequest(source, { authenticated: true, responseType: "blob", fallbackMessage: "Не удалось загрузить фотографию" }) : Promise.resolve(source);
    void request.then((blob) => {
      if (!active || !(blob instanceof Blob)) return;

      url = URL.createObjectURL(blob);
      setPreview({ source, url });
    }).catch(() => {
      if (active) setFailed(true);
    });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, privateImage]);
  const url = typeof source === "string" && !privateImage ? source : preview?.source === source ? preview.url : undefined;

  if (!url) return <span className={className}>{failed ? "Фото недоступно" : "Загружаем фото…"}</span>;

  return (
    <a href={url.startsWith("blob:") ? url : undefined} target="_blank" rel="noopener noreferrer" aria-label="Открыть фотографию">
      <AssetImage src={url} alt={alt} width={640} height={480} className={className} />
    </a>
  );
}

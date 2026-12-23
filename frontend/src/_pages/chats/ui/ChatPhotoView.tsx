import { useEffect, useState } from "react";

import styles from "./ChatPhotoView.module.scss";

import type { ChatPhoto } from "@/src/entities/chat";

import { apiRequest } from "@/src/shared/api/client";
import { AssetImage } from "@/src/shared/ui/asset-image";
import { Icon } from "@/src/shared/ui/icon";
import { Modal } from "@/src/shared/ui/modal";

export function ChatPhotoImage({ photo, alt, large = false }: { photo: ChatPhoto; alt: string; large?: boolean }) {
  const [url, setUrl] = useState<string>();
  const { source } = photo;

  const privateImage = typeof source === "string" && /^\/chats\/[1-9]\d*\/messages\/[1-9]\d*\/photos\/\d+$/.test(source);
  useEffect(() => {
    if (typeof source === "string" && !privateImage) return;

    let active = true;
    let objectUrl = "";
    const request = typeof source === "string" ? apiRequest(source, { authenticated: true, responseType: "blob" }) : Promise.resolve(source);
    void request.then((blob) => {
      if (active && blob instanceof Blob) {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
    }).catch(() => undefined);

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source, privateImage]);
  const src = typeof source === "string" && !privateImage ? source : url;

  return src ? (
    <AssetImage
      src={src}
      alt={alt}
      width={large ? 1024 : 240}
      height={large ? 768 : 180}
      className={large ? styles.fullImage : styles.image}
      eager={large || typeof source === "string"}
    />
  ) : (
    <span className={styles.image} role="img" aria-label={alt} />
  );
}

export function ChatPhotoView({ photos, initialIndex, onClose }: {
  photos: ChatPhoto[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const multiple = photos.length > 1;

  function move(direction: number) {
    setIndex((previous) => (previous + direction + photos.length) % photos.length);
  }

  return (
    <Modal
      title="Просмотр фото"
      hideTitle
      size="wide"
      onClose={onClose}
      onKeyDown={(event) => {
        if (!multiple || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;

        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }}
    >
      <div className={styles.viewer}>
        <ChatPhotoImage key={photos[index].id} photo={photos[index]} alt={`Фотография ${index + 1}`} large />
        {multiple && (
          <>
            <button type="button" className={styles.previous} onClick={() => move(-1)} aria-label="Предыдущая фотография">
              <Icon name="chevron" />
            </button>
            <button type="button" className={styles.next} onClick={() => move(1)} aria-label="Следующая фотография">
              <Icon name="chevron" />
            </button>
          </>
        )}
      </div>
      {multiple && (
        <p className={styles.counter} role="status">
          {index + 1} из {photos.length}
        </p>
      )}
    </Modal>
  );
}

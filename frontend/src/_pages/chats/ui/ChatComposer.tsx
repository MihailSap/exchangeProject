import { useRef, useState } from "react";

import styles from "./ChatComposer.module.scss";
import { ChatPhotoImage } from "./ChatPhotoView";

import type { ChatPhoto } from "@/src/entities/chat";
import type { ChangeEvent, FormEvent } from "react";

import { Icon } from "@/src/shared/ui/icon";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

const textLimit = 2000;
const fileLimit = 5;
const photoSize = 8 * 1024 * 1024;
const photoTypes = ["image/jpeg", "image/png", "image/webp"];

export function ChatComposer({ onSend }: { onSend: (text: string, photos: ChatPhoto[]) => Promise<void> }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<ChatPhoto[]>([]);
  const [sending, setSending] = useState(false);
  const { notify } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const valid = text.length <= textLimit && (text.trim().length > 0 || photos.length > 0);

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;

    let error = "";
    if (files.some((file) => !photoTypes.includes(file.type) || !file.size))
      error = "Выберите фотографии в формате JPG, PNG или WebP.";
    else if (files.some((file) => file.size > photoSize))
      error = "Размер каждой фотографии должен быть не больше 8 МБ.";
    else if (photos.length + files.length > fileLimit)
      error = "Можно прикрепить до 5 фотографий.";

    if (error) {
      notify({ kind: "error", title: error });

      return;
    }

    setPhotos((previous) => [...previous, ...files.map((source) => ({ id: crypto.randomUUID(), source }))]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !valid) return;

    locked.current = true;
    setSending(true);
    try {
      await onSend(text.trim(), photos);
      setText("");
      setPhotos([]);
    } catch (cause: unknown) {
      notify({ kind: "error", title: cause instanceof Error ? cause.message : "Не удалось отправить сообщение." });
    } finally {
      locked.current = false;
      setSending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      {photos.length > 0 && (
        <ul className={styles.photos} aria-label="Фотографии к сообщению">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <ChatPhotoImage photo={photo} alt={`Вложение ${index + 1}`} />
              <button
                type="button"
                aria-label={`Удалить вложение ${index + 1}`}
                disabled={sending}
                onClick={() => setPhotos((previous) => previous.filter((item) => item.id !== photo.id))}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.row}>
        <button
          className={styles.attach}
          type="button"
          disabled={sending || photos.length >= fileLimit}
          aria-label="Прикрепить фотографии"
          title="До 5 фотографий в формате JPG, PNG или WebP"
          onClick={() => fileInput.current?.click()}
        >
          <Icon name="plus" />
        </button>
        <input
          ref={fileInput}
          hidden
          type="file"
          accept={photoTypes.join(",")}
          multiple
          aria-label="Фотографии к сообщению"
          onChange={selectFiles}
        />
        <textarea
          className={styles.textarea}
          aria-label="Сообщение"
          rows={1}
          maxLength={textLimit}
          value={text}
          placeholder="Напишите сообщение…"
          readOnly={sending}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;

            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
        />
        <button
          className={styles.send}
          type="submit"
          disabled={!valid || sending}
          aria-label={sending ? "Отправляем сообщение" : "Отправить сообщение"}
          title="Отправить сообщение"
        >
          <Icon name="arrowUp" />
        </button>
      </div>
    </form>
  );
}

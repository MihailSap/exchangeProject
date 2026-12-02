import { useEffect, useState } from "react";

import styles from "./ChatWorkspace.module.scss";
import { toChatLot } from "../model/chat-lot";

import type { ChatLot } from "@/src/entities/chat";

import { getLotList } from "@/src/entities/lot";
import { Loading } from "@/src/shared/ui/loading";
import { Modal } from "@/src/shared/ui/modal";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

export function ChatProposal({ account, onClose, onPropose }: {
  account: number;
  onClose: () => void;
  onPropose: (lots: ChatLot[]) => Promise<boolean>;
}) {
  const { notify } = useToast();
  const [lots, setLots] = useState<ChatLot[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      const results: ChatLot[] = [];
      const perPage = 30;
      for (let page = 1; active; page++) {
        const response = await getLotList({ by_user: account, statuses: ["ACTIVE"], page, per_page: perPage }, account);
        if (!active) return;

        results.push(...response.lots.map(toChatLot));
        if (!response.lots.length || page * perPage >= response.total) break;
      }

      if (active) setLots(results);
    })().catch((cause: unknown) => {
      if (!active) return;

      const message = cause instanceof Error ? cause.message : "Не удалось загрузить ваши лоты.";
      setError(message);
      notify({ kind: "error", title: message });
    });

    return () => {
      active = false;
    };
  }, [account, attempt, notify]);

  return (
    <Modal title="Предложить обмен" onClose={onClose} busy={busy}>
      {error ? (
        <>
          <p role="status" className={styles.dialogCopy}>{error}</p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
          >
            Повторить
          </button>
        </>
      ) : !lots ? <Loading label="Загружаем ваши лоты…" /> : lots.length ? (
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !selected.length) return;

          setBusy(true);
          try {
            if (await onPropose(lots.filter((lot) => selected.includes(lot.id)))) onClose();
          } finally {
            setBusy(false);
          }
        }}
        >
          <fieldset className={styles.lotPicker} disabled={busy}>
            <legend>Выберите, что готовы предложить</legend>
            {lots.map((lot) => (
              <label key={lot.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(lot.id)}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelected((previous) => checked ? [...previous, lot.id] : previous.filter((id) => id !== lot.id));
                  }}
                />
                {lot.title}
              </label>
            ))}
          </fieldset>
          <button type="submit" className={styles.primary} disabled={busy || !selected.length}>
            {busy ? "Отправляем…" : "Отправить предложение"}
          </button>
        </form>
      ) : (
        <p className={styles.dialogCopy}>Добавьте и опубликуйте лот, чтобы предложить обмен.</p>
      )}
    </Modal>
  );
}

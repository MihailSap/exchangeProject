import styles from "./LoadMore.module.scss";

export function LoadMore({ onClick, busy = false, retry = false }: {
  onClick: () => void;
  busy?: boolean;
  retry?: boolean;
}) {
  return (
    <button type="button" className={styles.button} onClick={onClick} disabled={busy}>
      {busy ? "Загружаем…" : retry ? "Повторить" : "Загрузить ещё"}
    </button>
  );
}

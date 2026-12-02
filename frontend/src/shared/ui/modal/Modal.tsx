"use client";

import { useEffect, useId, useRef } from "react";

import styles from "./Modal.module.scss";

import type { KeyboardEventHandler, ReactNode } from "react";

type ModalProps = {
  title: string;
  hideTitle?: boolean;
  children: ReactNode;
  onClose: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
  busy?: boolean;
  dismissable?: boolean;
  size?: "default" | "wide";
};

export function Modal({ title, hideTitle = false, children, onClose, onKeyDown, busy = false, dismissable = true, size = "default" }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  return (
    <dialog
      className={`${styles.dialog} ${size === "wide" ? styles.wide : ""}`}
      ref={ref}
      aria-label={hideTitle ? title : undefined}
      aria-labelledby={hideTitle ? undefined : titleId}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && dismissable) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy && dismissable) {
          const box = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            onClose();
        }
      }}
    >
      {(!hideTitle || dismissable) && (
        <div className={hideTitle ? `${styles.heading} ${styles.closeOnly}` : styles.heading}>
          {!hideTitle && <h2 id={titleId}>{title}</h2>}
          {dismissable && (
            <button type="button" aria-label="Закрыть окно" disabled={busy} onClick={onClose}>
              ×
            </button>
          )}
        </div>
      )}
      {children}
    </dialog>
  );
}

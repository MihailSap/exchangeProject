"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { LotExchangeDetails } from "./LotExchangeDetails";
import { LotGallery } from "./LotGallery";
import { LotOwner } from "./LotOwner";
import styles from "./LotPage.module.scss";
import { useLot } from "../model/use-lot";

import type { ReactNode } from "react";

import { canDeleteLot, getLotPath, republishLot, restoreHiddenLot } from "@/src/entities/lot";
import { DeleteLotDialog } from "@/src/features/lot-management";
import { ReportButton } from "@/src/features/report";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { SiteHeader, SiteFooter } from "@/src/widgets/site-chrome";

const LABELS = {
  DRAFT: "Черновик",
  ACTIVE: "Активен",
  MODERATION: "На модерации",
  REJECTED: "Отклонён",
  ARCHIVED: "В архиве",
  IN_EXCHANGE: "В обмене",
  COMPLETED: "Обмен завершён",
  HIDDEN: "Скрыт модератором",
  DELETED: "Удалён",
};

const DELIVERY = { BOTH: "Доставка и самовывоз", DELIVERY: "Доставка", PICKUP: "Самовывоз" };
export function LotPage({ id, notFoundContent }: {
  id: number;
  notFoundContent?: ReactNode;
}) {
  const { lot, setLot, loaded, error, missing, retry, user, router } = useLot(id, false, Boolean(notFoundContent));
  const pathname = usePathname();
  const { notify } = useToast();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const own = user?.id === lot?.owner.id;
  useEffect(() => {
    if (lot) document.title = `Меняемся - ${lot.title}`;
  }, [lot]);
  const canManage = user?.status === "ACTIVE" && user.emailConfirmed;

  async function republish() {
    if (!lot || busy) return;

    setBusy(true);
    try {
      const updated = await republishLot(lot);
      setLot(updated);

      notify({
        kind: "success",
        title: "Лот опубликован заново",
      });
    } catch (error) {
      notify({
        kind: "error",
        title: error instanceof Error ? error.message : "Не удалось изменить лот",
      });
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!lot || busy) return;

    setBusy(true);
    try {
      setLot(await restoreHiddenLot(lot));
      notify({ kind: "success", title: "Лот возвращён на модерацию" });
    } catch (failure) {
      notify({ kind: "error", title: failure instanceof Error ? failure.message : "Не удалось вернуть лот" });
    } finally {
      setBusy(false);
    }
  }

  if (missing) return notFoundContent;

  return (
    <div className={`sitePage ${styles.page}`}>
      <SiteHeader ownLot={loaded && own} />
      <main className={styles.main}>
        <Breadcrumbs
          items={[
            { label: "Главная", href: "/" },
            {
              label: own || !lot ? "Личный кабинет" : lot.owner.name,
              href: own || !lot ? "/profile" : `/users/${lot.owner.id}`,
            },
            { label: lot?.title ?? "Лот" },
          ]}
        />
        {!loaded || !lot ? (
          <section className={styles.loading} aria-live="polite">
            {error ? (
              <>
                <h1>Не удалось загрузить лот</h1>
                <p>{error}</p>
                <button type="button" onClick={retry}>
                  Повторить
                </button>
              </>
            ) : (
              <Loading label="Загружаем лот…" />
            )}
          </section>
        ) : (
          <>
            <h1>{lot.title}</h1>
            <div className={styles.meta}>
              <span className={`${styles.status} ${styles[lot.status]}`}>{LABELS[lot.status]}</span>
              {lot.published_at && (
                <time dateTime={lot.published_at}>
                  Опубликован {new Intl.DateTimeFormat("ru-RU").format(new Date(lot.published_at))}
                </time>
              )}
            </div>
            {(own || user?.role === "ADMIN") && ["REJECTED", "HIDDEN"].includes(lot.status) && lot.reject_reason && (
              <div className={styles.rejection} role="status">
                <strong>Причина отклонения</strong>
                <p>{lot.reject_reason}</p>
              </div>
            )}
            <div className={styles.layout}>
              <div className={styles.details}>
                <LotGallery key={lot.id} lot={lot} />
                <section className={styles.description}>
                  <h2>Описание</h2>
                  <p>{lot.description || "Описание не добавлено"}</p>

                </section>
                <LotExchangeDetails lot={lot} />
              </div>
              <aside className={styles.summary}>
                <strong className={styles.price}>
                  {lot.estimated_cost?.toLocaleString("ru-RU") ?? "—"} ₽
                </strong>
                <section className={styles.lotDetails}>
                  <h2>Детали лота</h2>
                  <dl>
                    <dt>Тип предложения</dt>
                    <dd>{lot.type === "PRODUCT" ? "Товар" : "Услуга"}</dd>
                    <dt>Категория</dt>
                    <dd>{lot.category?.name ?? "—"}</dd>
                    <dt>Регион</dt>
                    <dd>{lot.region}</dd>
                    <dt>Способ передачи</dt>
                    <dd>{DELIVERY[lot.delivery_method]}</dd>
                  </dl>
                </section>
                <LotOwner key={lot.owner.id} lot={lot} user={user} own={own} />
                <div className={styles.buttons}>
                  {lot.status === "HIDDEN" && user?.role === "ADMIN" && user.status === "ACTIVE" && <button className={styles.secondary} type="button" disabled={busy} onClick={() => void restore()}>Вернуть на модерацию</button>}
                  {own ? (
                    <>
                      {["ACTIVE", "DRAFT", "REJECTED", "MODERATION"].includes(lot.status) &&
                        (canManage ? (
                          <Link href={`${getLotPath(lot)}/edit`} className={styles.primary}>
                            Редактировать
                            {" "}
                            <Icon name="arrow" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className={styles.primary}
                            title="Подтвердите почту для управления лотами"
                          >
                            Редактировать
                          </button>
                        ))}
                      {lot.status === "ARCHIVED" && (
                        <button
                          type="button"
                          className={styles.primary}
                          disabled={!canManage || busy}
                          onClick={() => void republish()}
                        >
                          Опубликовать заново
                          {" "}
                          <Icon name="arrow" />
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.danger}
                        disabled={
                          busy || !canManage || !canDeleteLot(lot.status)
                        }
                        onClick={() => setDeleting(true)}
                      >
                        <Icon name="trash" />
                        Удалить лот
                      </button>
                    </>
                  ) : (
                    <>
                      {lot.status === "ACTIVE" && (!user || canManage) ? (
                        <Link href={`/offers/new/${lot.id}`} className={styles.primary}>
                          <Icon name="swap" />
                          Предложить обмен
                        </Link>
                      ) : (
                        <button type="button" className={styles.primary} disabled>
                          <Icon name="swap" />
                          Предложить обмен
                        </button>
                      )}
                      {lot.status === "ACTIVE" ? (
                        <Link className={styles.secondary} href={`/chats?lot=${id}`}>
                          Написать владельцу
                        </Link>
                      ) : (
                        <button type="button" className={styles.secondary} disabled>Написать владельцу</button>
                      )}
                    </>
                  )}
                </div>
                <div className={styles.summaryFooter}>
                  <p className={styles.note}>
                    <Icon name="check" />
                    Обсудите условия для обмена
                  </p>
                  {!own && <ReportButton target={{
                    type: "LOT", id: String(lot.id), label: lot.title, href: pathname,
                    subject: { id: String(lot.owner.id), name: lot.owner.name },
                    photos: lot.photos.slice(0, 1).map((photo) => ({ id: String(photo.id), name: lot.title, source: photo.name })),
                  }}
                  />}
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
      <SiteFooter />
      {deleting && lot && (
        <DeleteLotDialog
          lot={lot}
          onClose={() => setDeleting(false)}
          onDelete={() => {
            setDeleting(false);
            notify({ kind: "success", title: "Лот удалён" });
            router.replace("/profile");
          }}
        />
      )}
    </div>
  );
}

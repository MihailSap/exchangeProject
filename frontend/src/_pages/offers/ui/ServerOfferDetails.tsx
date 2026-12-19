"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { OfferLotSections } from "./OfferLotSections";
import { OfferReview } from "./OfferReview";
import styles from "./Offers.module.scss";
import { loadActiveOfferLots } from "../model/offer-lot";

import type { ExchangeLotItem } from "../model/offer-lot";
import type { OfferAction, OfferLotPreview, OfferReference, ServerOffer } from "@/src/entities/offer";
import type { AuthUser } from "@/src/entities/session";

import { invalidateLots } from "@/src/entities/lot";
import { changeOffer, getOffer, offerDirection, offerPath, offerReferenceLinks, offerResultDate, offerStage } from "@/src/entities/offer";
import { readSession } from "@/src/entities/session";
import { syncOfferConversation } from "@/src/features/chat-offer";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { ApiError } from "@/src/shared/api/client";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { Loading } from "@/src/shared/ui/loading";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferPartner } from "@/src/widgets/offer-list";

type Stage = ReturnType<typeof offerStage>;

const actions: Record<OfferAction, { label: string; success: string }> = {
  accept: { label: "Принять", success: "Предложение принято" },
  reject: { label: "Отклонить", success: "Предложение отклонено" },
  cancel: { label: "Отменить", success: "Предложение отменено" },
  complete: { label: "Обмен состоялся", success: "Подтверждение сохранено" },
  fail: { label: "Обмен не состоялся", success: "Результат обмена сохранён" },
};

export function ServerOfferDetails({ id, stage, user }: { id: number; stage: Stage; user: AuthUser }) {
  const router = useRouter();
  const report = useOfferFeedback();
  const { notify } = useToast();
  const [offer, setOffer] = useState<ServerOffer>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [action, setAction] = useState<OfferAction>();
  const [lotDetails, setLotDetails] = useState<{ offer: ServerOffer; cards: Map<number, OfferLotPreview>; error?: string }>();
  const [lotAttempt, setLotAttempt] = useState(0);

  useEffect(() => {
    if (readSession()?.user.id !== user.id) return;

    let active = true;
    void getOffer(id).then((offer) => {
      if (!active || readSession()?.user.id !== user.id) return;

      if (!offerDirection(offer, user.id)) router.replace("/");
      else if (offerStage(offer.status) !== stage) router.replace(offerPath(id, offer.status));
      else setOffer(offer);
    }).catch((cause: unknown) => {
      if (!active || readSession()?.user.id !== user.id) return;

      if (cause instanceof ApiError && cause.status === 404) router.replace("/");
      else setError(report(cause, "Не удалось открыть предложение."));
    });

    return () => {
      active = false;
    };
  }, [attempt, id, report, router, stage, user.id]);

  useEffect(() => {
    if (!offer || readSession()?.user.id !== user.id) return;

    let active = true;
    void loadActiveOfferLots(offer).then(({ cards, error }) => {
      if (!active || readSession()?.user.id !== user.id) return;

      setLotDetails({
        offer,
        cards,
        error: error ? report(error, "Не удалось загрузить данные лотов.") : undefined,
      });
    });

    return () => {
      active = false;
    };
  }, [offer, lotAttempt, report, user.id]);

  useEffect(() => {
    if (!offer || action || ["COMPLETED", "REJECTED", "CANCELLED"].includes(offer.status)) return;

    let active = true;
    let pending = false;

    async function refreshQuietly() {
      if (!active || pending || document.visibilityState !== "visible" || readSession()?.user.id !== user.id) return;

      pending = true;
      try {
        const updated = await getOffer(id);
        if (!active || readSession()?.user.id !== user.id) return;

        if (offerStage(updated.status) !== stage) router.replace(offerPath(id, updated.status));
        else setOffer((current) => JSON.stringify(current) === JSON.stringify(updated) ? current : updated);
      } catch {
        return;
      } finally {
        pending = false;
      }
    }

    const timer = window.setInterval(() => void refreshQuietly(), 10_000);
    window.addEventListener("focus", refreshQuietly);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshQuietly);
    };
  }, [offer?.status, action, id, router, stage, user.id]);

  function refresh() {
    setError("");
    setOffer(undefined);
    setAttempt((value) => value + 1);
  }

  async function submit(next: OfferAction) {
    if (action || readSession()?.user.id !== user.id) return;

    setAction(next);
    try {
      const updated = await changeOffer(id, next);
      invalidateLots();
      if (readSession()?.user.id !== user.id) return;

      notify({ kind: "success", title: actions[next].success });
      if (next === "accept") {
        void syncOfferConversation(updated, user.id).catch((cause: unknown) =>
          report(cause, "Не удалось открыть переписку по предложению."),
        );
      }

      if (offerStage(updated.status) !== stage) router.replace(offerPath(id, updated.status));
      else setOffer(updated);
    } catch (cause: unknown) {
      if (readSession()?.user.id !== user.id) return;

      report(cause, "Не удалось изменить предложение.");
      if (cause instanceof ApiError && cause.status === 409) refresh();
    } finally {
      setAction(undefined);
    }
  }

  if (!offer) {
    if (!error) return <Loading label="Загружаем предложение…" />;

    return (
      <div className={styles.empty} role="status">
        <p>{error}</p>
        <button type="button" className={styles.secondary} onClick={refresh}>Повторить</button>
      </div>
    );
  }

  const incoming = offerDirection(offer, user.id) === "INCOMING";
  const canAct = user.status === "ACTIVE" && user.emailConfirmed;
  const exchanging = offer.status === "ACCEPTED" || offer.status === "HALF_COMPLETED";
  const confirmed = incoming ? offer.server.recipientCompleted : offer.server.initiatorCompleted;
  const canFinish = user.emailConfirmed && (user.status === "ACTIVE" || user.status === "FROZEN");
  const allowed: OfferAction[] = stage === "pending"
    ? canAct ? incoming ? ["accept", "reject"] : ["cancel"] : []
    : exchanging && canFinish ? confirmed ? ["fail"] : ["complete", "fail"] : [];

  const title = stage === "pending" ? incoming ? "Предложение на ваш лот" : "Ваше предложение"
    : stage === "closed" ? offer.status === "REJECTED" ? "Предложение отклонено" : "Обмен отменён" : exchanging ? "Обмен принят" : "Обмен завершён";

  const resultDate = offerResultDate(offer);
  const currentLots = lotDetails?.offer === offer ? lotDetails : undefined;
  const toItem = ({ id, label }: OfferReference): ExchangeLotItem =>
    currentLots?.cards.get(id) ?? { id: String(id), title: label };

  const links = offerReferenceLinks(offer, user.id);
  const partner = incoming ? offer.server.initiator : offer.server.recipient;

  return (
    <>
      <Breadcrumbs items={[
        { label: "Главная", href: "/" },
        { label: "Предложения", href: "/offers" },
        { label: title },
      ]}
      />
      <header className={styles.pageHead}>
        <h1 className={styles.title}>{title}</h1>
        {(!exchanging && stage !== "pending") && (
          <p className={styles.caption}>
            {offer.status === "COMPLETED" ? "Дата завершения" : offer.status === "REJECTED" ? "Дата отклонения" : "Дата отмены"}: {resultDate ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeStyle: "short" }).format(new Date(resultDate)) : "—"}
          </p>
        )}
      </header>
      <OfferLotSections
        incoming={incoming}
        offeredLabel={incoming ? "Покупатель отдаёт" : "Вы отдаёте"}
        offered={offer.server.offered.map(toItem)}
        target={toItem(offer.server.target)}
        lotHref={links.lot}
        partner={<OfferPartner partner={{ name: partner.label, tone: "blue" }} href={links.partner} />}
        message={offer.server.message}
        loading={!currentLots}
        actions={(
          <>
            {(canAct || user.status === "FROZEN") && <Link href={`/chats?offer=${id}`} className={styles.secondary}>Открыть переписку</Link>}
            {exchanging && (
              <p className={styles.caption}>
                {confirmed ? "Вы подтвердили обмен" : "Подтвердите результат обмена после встречи"}
              </p>
            )}
            {allowed.map((next) => (
              <button
                key={next}
                type="button"
                className={next === "accept" || next === "complete" ? styles.primary : styles.danger}
                disabled={Boolean(action)}
                onClick={() => void submit(next)}
              >
                {action === next ? "Сохраняем…" : actions[next].label}
              </button>
            ))}
            {exchanging && (
              <button type="button" className={styles.secondary} disabled={Boolean(action)} onClick={refresh}>
                Обновить статус
              </button>
            )}
          </>
        )}
      />
      {offer.status === "COMPLETED" && canAct && <OfferReview offer={offer} viewerId={user.id} alreadyReviewed={false} partner={{ name: partner.label, tone: "blue" }} partnerHref={links.partner} />}
      {currentLots?.error && (
        <div className={styles.empty} role="status">
          <p>{currentLots.error}</p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              setLotDetails(undefined);
              setLotAttempt((value) => value + 1);
            }}
          >
            Повторить загрузку лотов
          </button>
        </div>
      )}
    </>
  );
}

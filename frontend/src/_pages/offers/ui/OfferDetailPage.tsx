"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { OfferLotSections } from "./OfferLotSections";
import { OfferReview } from "./OfferReview";
import styles from "./Offers.module.scss";
import { OfferShell } from "./OfferShell";
import { ServerOfferDetails } from "./ServerOfferDetails";

import type { LocalOffer, OfferAction } from "@/src/entities/offer";
import type { AuthUser } from "@/src/entities/session";

import { CatalogLotCard } from "@/src/entities/lot/ui";
import { changeLocalOffer, exampleMessage, getLocalOffer, localOfferPath, offerReferenceLinks, offerResultDate, offerStage, previewOffer, serverOffers } from "@/src/entities/offer";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { ApiError } from "@/src/shared/api/client";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferPartner } from "@/src/widgets/offer-list";

type Stage = ReturnType<typeof offerStage>;

const successMessage: Record<OfferAction, string> = {
  accept: "Предложение принято",
  cancel: "Предложение отменено",
  reject: "Предложение отклонено",
  fail: "Результат обмена сохранён",
  complete: "Подтверждение сохранено",
};

function Details({ id, user, stage }: { id: number; user: AuthUser; stage: Stage }) {
  const router = useRouter();
  const report = useOfferFeedback();
  const { notify } = useToast();
  const [offer, setOffer] = useState<LocalOffer>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [action, setAction] = useState<OfferAction>();

  useEffect(() => {
    let active = true;
    void getLocalOffer(user.id, id).then((result) => {
      if (!active) return;

      if (offerStage(result.status) !== stage) router.replace(localOfferPath(id, result.status));
      else setOffer(result);
    }).catch((cause: unknown) => {
      if (!active) return;

      if (cause instanceof ApiError && cause.status === 404) router.replace("/");
      else setError(report(cause, "Не удалось открыть предложение."));
    });

    return () => {
      active = false;
    };
  }, [id, user.id, stage, attempt, router, report]);

  const canAct = user.status === "ACTIVE" && Boolean(user.emailConfirmed);
  const canFinish = Boolean(user.emailConfirmed) && (user.status === "ACTIVE" || user.status === "FROZEN");

  useEffect(() => {
    if (!offer || action || ["COMPLETED", "REJECTED", "CANCELLED"].includes(offer.status)) return;

    let active = true;

    async function refreshQuietly() {
      if (document.visibilityState !== "visible") return;

      try {
        const result = await getLocalOffer(user.id, id);
        if (!active) return;

        if (offerStage(result.status) !== stage) router.replace(localOfferPath(id, result.status));
        else setOffer((current) => JSON.stringify(current) === JSON.stringify(result) ? current : result);
      } catch {
        return;
      }
    }

    const timer = window.setInterval(() => void refreshQuietly(), 3_000);
    window.addEventListener("focus", refreshQuietly);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshQuietly);
    };
  }, [offer?.status, action, id, router, stage, user.id]);

  function refresh() {
    setError(undefined);
    setOffer(undefined);
    setAttempt((value) => value + 1);
  }

  async function submit(next: OfferAction) {
    if (!(next === "complete" || next === "fail" ? canFinish : canAct) || action) return;

    setAction(next);
    try {
      const updated = await changeLocalOffer(user.id, id, next);
      notify({ kind: "success", title: successMessage[next] });
      if (offerStage(updated.status) !== stage) router.replace(localOfferPath(id, updated.status));
      else {
        setOffer(updated);
        setAction(undefined);
      }
    } catch (cause: unknown) {
      report(cause, "Не удалось изменить предложение.");
      if (cause instanceof ApiError && cause.status === 409) refresh();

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

  const preview = previewOffer(offer, user.id);
  const links = offerReferenceLinks(offer, user.id);
  const pending = stage === "pending";
  const closed = stage === "closed";
  const completed = offer.status === "COMPLETED";
  const rejected = offer.status === "REJECTED";
  const resultDate = offerResultDate(offer);
  const half = offer.status === "HALF_COMPLETED";
  const title = pending
    ? preview.incoming ? "Предложение на ваш лот" : "Ваше предложение"
    : closed ? "Обмен не состоялся" : completed ? "Обмен завершён!" : "Обмен принят";

  return (
    <>
      <Breadcrumbs items={[
        { label: "Главная", href: "/" },
        { label: "Предложения", href: "/offers" },
        { label: title },
      ]}
      />
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.intro}>
            {pending
              ? preview.incoming ? "Посмотрите, что вам предлагают взамен." : "Посмотрите состав и статус предложения."
              : closed ? "Вы можете найти другой вариант обмена в каталоге."
                : completed ? "Спасибо, что даёте вещам вторую жизнь." : "Согласуйте передачу лотов и подтвердите результат."}
          </p>
        </div>
        {!pending && (
          <Link href="/offers" className={styles.secondary}>
            <Icon name="back" />
            К предложениям
          </Link>
        )}
      </div>
      {pending ? (
        <OfferLotSections
          incoming={preview.incoming}
          offeredLabel={preview.incoming ? "Вам предлагают" : "Вы отдаёте"}
          offered={preview.bundle}
          target={preview.target}
          lotHref={links.lot}
          partner={<OfferPartner partner={preview.partner} href={links.partner} />}
          message={offer.hasMessage ? offer.message ?? exampleMessage : undefined}
          contact={preview.incoming && (
            <button className={styles.secondary} type="button">Написать покупателю</button>
          )}
          actions={canAct && (preview.incoming ? (
            <>
              <button type="button" className={styles.primary} disabled={Boolean(action)} onClick={() => void submit("accept")}>
                {action === "accept" ? "Принимаем…" : "Принять"}
              </button>
              <button type="button" className={styles.danger} disabled={Boolean(action)} onClick={() => void submit("reject")}>
                {action === "reject" ? "Отклоняем…" : "Отклонить"}
              </button>
            </>
          ) : (
            <button type="button" className={styles.danger} disabled={Boolean(action)} onClick={() => void submit("cancel")}>
              {action === "cancel" ? "Отменяем…" : "Отменить"}
            </button>
          ))}
        />
      ) : (
        <>
          <section className={`${styles.banner} ${closed ? styles.closed : ""}`}>
            <span className={styles.emblem}>
              {closed ? <Icon name="close" /> : completed
                ? <Image src="/images/offers/completed-check.svg" alt="" width={32} height={32} /> : <Icon name="check" />}
            </span>
            <div>
              <strong>{closed ? rejected ? "Предложение отклонено" : "Предложение отменено" : completed
                ? "Обе стороны подтвердили обмен" : "Вы договорились об обмене"}
              </strong>
              <p>{closed ? "Передачи лотов по этому предложению не будет." : completed
                ? "Вы можете поделиться впечатлениями об обмене." : half
                  ? "Подтверждение одной стороны получено." : "Подтвердите обмен после встречи."}
              </p>
              {(closed || completed) && (
                <p>
                  {completed ? "Дата завершения" : rejected ? "Дата отклонения" : "Дата отмены"}: {resultDate ? <time dateTime={resultDate}>{new Date(resultDate).toLocaleString("ru-RU")}</time> : "—"}
                </p>
              )}
            </div>
          </section>
          <div className={styles.outcome}>
            {completed && canAct ? <OfferReview offer={offer} local viewerId={user.id} alreadyReviewed={Boolean(offer.review)} partner={preview.partner} partnerHref={links.partner} /> : (
              <section className={styles.panel}>
                <h2>{closed ? "Участник предложения" : completed ? "Участник обмена" : "Подтверждение обмена"}</h2>
                <div className={styles.partnerPanel}>
                  <OfferPartner partner={preview.partner} href={links.partner} />
                </div>
                {closed && <Link className={styles.primary} href="/catalog">Перейти в каталог</Link>}
                {!closed && !completed && canFinish && (
                  <>
                    {!offer.confirmedByViewer && (
                      <button type="button" className={styles.primary} disabled={Boolean(action)} onClick={() => void submit("complete")}>
                        {action === "complete" ? "Подтверждаем…" : "Обмен состоялся"}
                      </button>
                    )}
                    <button type="button" className={styles.danger} disabled={Boolean(action)} onClick={() => void submit("fail")}>
                      {action === "fail" ? "Отменяем…" : "Обмен не состоялся"}
                    </button>
                    {half && <button type="button" className={styles.secondary} disabled={Boolean(action)} onClick={refresh}>Обновить статус</button>}
                  </>
                )}
              </section>
            )}
            <section className={styles.panel}>
              <div className={styles.sectionHead}>
                <h2>{completed ? "Вы обменялись" : "Лоты в предложении"}</h2>
                <Image src="/images/offers/exchange-arrows.svg" alt="" width={24} height={24} />
              </div>
              <div className={styles.resultLots}>
                {[{ label: "Ваши лоты", lots: preview.mine }, { label: "Лоты участника", lots: preview.theirs }].map(({ label, lots }) => (
                  <div className={styles.resultColumn} key={label}>
                    <p className={styles.caption}>{label}</p>
                    {lots.map((lot, index) => <CatalogLotCard key={lot.id} item={lot} exchange eager={index < 2} href={links.lot(lot.id)} />)}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}

export function OfferDetailPage({ id, stage }: { id: number; stage: Stage }) {
  const Content = serverOffers ? ServerOfferDetails : Details;

  return <OfferShell>{(user) => <Content key={`${user.id}:${id}:${stage}`} id={id} stage={stage} user={user} />}</OfferShell>;
}

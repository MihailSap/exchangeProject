"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { ExchangeLots, ExchangePrice, ExchangeTotal } from "./ExchangeLots";
import { OfferLotPicker } from "./OfferLotPicker";
import styles from "./Offers.module.scss";
import { OfferShell } from "./OfferShell";
import { offerLotFromEntity } from "../model/offer-lot";

import type { Lot } from "@/src/entities/lot";
import type { FormEvent } from "react";

import { getLot } from "@/src/entities/lot";
import { CatalogLotCard } from "@/src/entities/lot/ui";
import { configuredOfferPath, createLocalOffer, createOffer, previewLot, previewPartner, serverOffers } from "@/src/entities/offer";
import { readSession } from "@/src/entities/session";
import { useOfferFeedback } from "@/src/features/offer-flow";
import { ApiError } from "@/src/shared/api/client";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { FormField } from "@/src/shared/ui/form-field";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferPartner } from "@/src/widgets/offer-list";

const messageLimit = 500;

function Composer({ lotId, viewerId }: { lotId: number; viewerId: number }) {
  const router = useRouter();
  const report = useOfferFeedback();
  const { notify } = useToast();
  const [target, setTarget] = useState<Lot>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Lot[]>([]);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getLot(lotId).then((lot) => {
      if (!active) return;

      if (lot.owner.id === viewerId || lot.status !== "ACTIVE") router.replace("/");
      else setTarget(lot);
    }).catch((cause: unknown) => {
      if (!active) return;

      if (cause instanceof ApiError && cause.status === 404) router.replace("/");
      else setError(report(cause, "Не удалось загрузить лот."));
    });

    return () => {
      active = false;
    };
  }, [lotId, viewerId, attempt, router, report]);

  const messageError = message.length > messageLimit ? `Не более ${messageLimit} символов.` : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || busy || !selected.length || messageError || readSession()?.user.id !== viewerId) return;

    setBusy(true);
    try {
      const ids = selected.map(({ id }) => id);
      const offer = serverOffers
        ? await createOffer(lotId, ids, message.trim())
        : await createLocalOffer(viewerId, target.owner.id, lotId, ids, message.trim());

      if (readSession()?.user.id !== viewerId) return;

      notify({ kind: "success", title: "Предложение отправлено" });
      router.push(configuredOfferPath(offer.id, offer.status));
    } catch (cause: unknown) {
      if (readSession()?.user.id === viewerId) report(cause, "Не удалось отправить предложение.");

      setBusy(false);
    }
  }

  const lot = serverOffers ? target && offerLotFromEntity(target) : previewLot(lotId, true);
  const lots = selected.map((lot) => serverOffers ? offerLotFromEntity(lot) : previewLot(lot.id));

  return (
    <>
      <Breadcrumbs items={[{ label: "Каталог", href: "/catalog" }, { label: lot?.title ?? "Лот", href: `/lots/${lotId}` }, { label: "Предложить обмен" }]} />
      <h1 className={styles.title}>Предложите свои лоты</h1>
      <p className={styles.intro}>Выберите, что готовы передать взамен.</p>
      {!target || !lot ? error ? (
        <div className={styles.empty} role="status">
          <p>{error}</p>
          <button
            className={styles.secondary}
            type="button"
            onClick={() => {
              setError(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Повторить
          </button>
        </div>
      ) : <Loading label="Загружаем лот…" /> : (
        <form className={styles.composition} onSubmit={(event) => void submit(event)}>
          <div className={styles.stack}>
            <section className={styles.panel}>
              <div className={styles.sectionHead}>
                <h2>Вы отдаёте</h2>
                {lots.length > 0 && <span className={styles.pill}>Выбрано {lots.length}</span>}
              </div>
              <p className={styles.caption}>Ваши лоты</p>
              <ExchangeLots
                lots={lots}
                lotHref={(id) => `/lots/${id}`}
                onRemove={busy ? undefined : (id) =>
                  setSelected((previous) => previous.filter((value) => String(value.id) !== id))
                }
              />
              <button className={styles.secondary} type="button" disabled={busy} onClick={() => setPicking(true)}>
                <Icon name="plus" />
                {lots.length ? "Добавить ещё лот" : "Добавить лот"}
              </button>
              {lots.length > 0 && <ExchangeTotal lots={lots} />}
            </section>
            <section className={styles.panel}>
              <FormField
                label="Комментарий к предложению"
                optional
                name="message"
                placeholder="Расскажите о лотах или предложите удобное время встречи."
                multiline
                value={message}
                onChange={setMessage}
                onBlur={() => setTouched(true)}
                error={touched ? messageError : undefined}
                maxLength={messageLimit}
                disabled={busy}
              />
            </section>
          </div>
          <aside className={styles.panel}>
            <h2>Вы получаете</h2>
            <p className={styles.caption}>Один лот в обмен на ваш набор</p>
            <CatalogLotCard item={lot} exchange eager href={`/lots/${lotId}`} />
            <OfferPartner partner={serverOffers ? { name: target.owner.name, tone: "blue" } : previewPartner(target.owner.id)} href={`/users/${target.owner.id}`} />
            {lots.length > 0 && <ExchangePrice offered={lots} target={lot} />}
            <button type="submit" className={styles.primary} disabled={!lots.length || busy || Boolean(messageError)}>
              {busy ? "Отправляем…" : "Предложить"}
            </button>
            <Link className={styles.secondary} href={`/lots/${lotId}`}>
              <Icon name="back" />
              {" "}
              Вернуться к лоту
            </Link>
          </aside>
        </form>
      )}
      {picking && (
        <OfferLotPicker
          viewerId={viewerId}
          chosen={selected.map(({ id }) => id)}
          onClose={() => setPicking(false)}
          onSelect={(lot) => {
            setSelected((previous) => previous.some(({ id }) => id === lot.id) ? previous : [...previous, lot]);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

export function OfferComposePage({ lotId }: { lotId: number }) {
  return <OfferShell write>{(user) => <Composer key={`${user.id}:${lotId}`} lotId={lotId} viewerId={user.id} />}</OfferShell>;
}

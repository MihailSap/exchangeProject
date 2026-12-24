"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { LotAttachmentDialog } from "./LotAttachmentDialog";
import { LotEstimate } from "./LotEstimate";
import styles from "./LotForm.module.scss";
import { LotPhotoReview } from "./LotPhotoReview";
import { LotPhotosField } from "./LotPhotosField";
import { LotStepper } from "./LotStepper";
import { LotWants } from "./LotWants";
import {
  canContinueLotStep,
  hasFormChanges,
  initialValues,
  parseTargetLot,
  readFormValues,
  restoreLotDraft,
  removeWantFromValues,
  formWants,
  toMultipart,
  validateLotForm,
} from "../model/form";
import { initialPhotos, photosChanged } from "../model/photos";

import type { LotAttachment } from "./LotAttachmentDialog";
import type { LotField, LotFormValues } from "../model/form";
import type { LotPhotoSelection } from "../model/photos";
import type { Lot, LotCategory } from "@/src/entities/lot";
import type { AuthUser } from "@/src/entities/session";
import type { FormEvent } from "react";

import { getLot, getLotCategories, saveLotDraft, submitLotDraft, updateLot } from "@/src/entities/lot";
import { getRegions } from "@/src/entities/profile";
import { ApiError } from "@/src/shared/api/client";
import { FormField } from "@/src/shared/ui/form-field";
import { Icon } from "@/src/shared/ui/icon";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

const FIRST_FIELDS: LotField[] = [
  "title",
  "description",
  "categoryId",
  "region",
  "type",
  "delivery",
  "cost",
  "photos",
];

export function LotForm({
  lot: originalLot,
  user,
  onSaved,
}: {
  lot: Lot | null;
  user: AuthUser;
  onSaved: (lot: Lot) => void;
}) {
  const [lot, setLot] = useState(originalLot);
  const [attachment, setAttachment] = useState<LotAttachment | null>(null);
  const [attachmentsChanged, setAttachmentsChanged] = useState(false);
  const [initial] = useState(() => initialValues(originalLot, user.region ?? ""));
  const [values, setValues] = useState(initial);
  const [savedDraft, setSavedDraft] = useState<LotFormValues | null>(null);
  const [touched, setTouched] = useState<Partial<Record<LotField, boolean>>>({});
  const [photos, setPhotos] = useState<LotPhotoSelection[]>(() => initialPhotos(lot));
  const [estimatePhotoVersion, setEstimatePhotoVersion] = useState(0);
  const files = photos.flatMap((photo) => (photo.kind === "file" ? [photo.file] : []));
  const [categories, setCategories] = useState<LotCategory[]>(lot?.category ? [lot.category] : []);
  const [targetLotTitles, setTargetLotTitles] = useState<Record<string, string>>({});
  const [regions, setRegions] = useState<string[]>([]);
  const [referenceError, setReferenceError] = useState("");
  const [referenceAttempt, setReferenceAttempt] = useState(0);
  const [step, setStep] = useState(1);
  const [lotQuery, setLotQuery] = useState("");
  const [keywordQuery, setKeywordQuery] = useState("");
  const [submitting, setBusy] = useState(false);
  const busy = submitting || attachment !== null;
  const [savedAt, setSavedAt] = useState("");
  const { notify } = useToast();
  const draftKey = `exchange.lot-draft.v1.${user.id}.${originalLot?.id ?? "new"}`;
  const draftMode = !lot || lot.status === "DRAFT";
  const draftBusy = useRef(false);
  const draftIdentity = useRef<string | undefined>(undefined);
  const lastDraft = useRef("");
  const autoSave = useRef<() => void>(() => undefined);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const errors = validateLotForm(
    values,
    regions,
    categories.map((category) => category.id),
    photos.length,
  );

  const photoChanges = Boolean(lot && photosChanged(lot, photos));
  const dirty = !lot || attachmentsChanged || photoChanges || hasFormChanges(values, initialValues(lot, user.region ?? ""));
  const firstValid = !FIRST_FIELDS.some((field) => errors[field]);
  const estimateReady = !(["title", "description", "categoryId", "region", "photos"] as const).some((field) => errors[field]);
  const estimatePhotos = photos.slice(0, 3);
  const wantsValid = !["wantTypes", "keywords", "targetCategoryIds", "targetLots"].some(
    (field) => errors[field as LotField],
  ) &&
      (!values.wantTypes.includes("LOT") || !lotQuery.trim()) &&
      (!values.wantTypes.includes("KEYWORDS") || !keywordQuery.trim());

  useEffect(() => {
    let active = true;
    setReferenceError("");
    Promise.allSettled([getLotCategories(), getRegions()]).then(
      ([categoryResult, regionResult]) => {
        if (!active) return;

        const failures: string[] = [];
        if (categoryResult.status === "fulfilled")
          setCategories(
            lot?.category && !categoryResult.value.some((item) => item.id === lot.category?.id)
              ? [...categoryResult.value, lot.category]
              : categoryResult.value,
          );
        else
          failures.push(
            categoryResult.reason instanceof Error
              ? categoryResult.reason.message
              : "Не удалось загрузить категории. Попробуйте ещё раз.",
          );

        if (regionResult.status === "fulfilled") setRegions(regionResult.value);
        else
          failures.push(
            regionResult.reason instanceof Error
              ? regionResult.reason.message
              : "Не удалось загрузить регионы. Попробуйте ещё раз.",
          );

        setReferenceError(failures.join(" "));
      },
    );

    return () => {
      active = false;
    };
  }, [lot, referenceAttempt]);
  useEffect(() => {
    let active = true;
    const targetIds = values.targetLots.flatMap((value) => {
      const id = parseTargetLot(value);
      return id ? [id] : [];
    });

    if (targetIds.length === 0) {
      setTargetLotTitles({});
      return () => {
        active = false;
      };
    }

    void Promise.allSettled(targetIds.map(async (id) => [id, (await getLot(Number(id))).title] as const)).then((results) => {
      if (!active) return;
      setTargetLotTitles(Object.fromEntries(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : [])));
    });

    return () => {
      active = false;
    };
  }, [values.targetLots]);
  useEffect(() => {
    try {
      const stored = readFormValues(JSON.parse(localStorage.getItem(draftKey) || "null"));
      if (!stored) return;

      const saved = stored;

      if (originalLot) {
        if (hasFormChanges(saved, initial)) setSavedDraft(saved);
      } else {
        setValues(saved);
        setSavedAt("Восстановлен сохранённый текст");
      }
    } catch {
      return;
    }
  }, [draftKey, originalLot, initial]);
  useEffect(() => {
    const timer = window.setInterval(() => autoSave.current(), 30_000);

    return () => clearInterval(timer);
  }, []);

  function change<K extends keyof LotFormValues>(field: K, value: LotFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function touch(field: LotField) {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  function field(
    fieldName: "title" | "description" | "cost",
    label: string,
    maxLength: number,
    multiline = false,
  ) {
    return (
      <FormField
        name={fieldName}
        label={label}
        maxLength={maxLength}
        value={values[fieldName]}
        required
        multiline={multiline}
        disabled={busy}
        error={touched[fieldName] ? errors[fieldName] : undefined}
        onChange={(value) => change(fieldName, value)}
        onBlur={() => touch(fieldName)}
      />
    );
  }

  async function persistDraft(): Promise<Lot> {
    const body = toMultipart(values, files);
    if (!lot) {
      draftIdentity.current ??= crypto.randomUUID();
      body.set("draftKey", draftIdentity.current);
    }

    body.delete("category_id");
    if (!values.region.trim()) body.delete("region");

    body.delete("estimated_cost");
    body.delete("delivery_method");
    if (values.categoryId) body.set("categoryId", values.categoryId);

    if (values.cost.trim() && Number.isFinite(Number(values.cost.replace(",", ".")))) body.set("estimatedCost", values.cost.replace(",", "."));

    body.set("deliveryMethod", values.delivery);
    photos.forEach((photo) => {
      if (photo.kind === "existing") body.append("photoIds", String(photo.photo.id));

      body.append("photoOrder", photo.kind === "existing" ? String(photo.photo.id) : "0");
    });
    const result = await saveLotDraft(body, lot);
    setLot(result);
    setPhotos(initialPhotos(result));
    lastDraft.current = JSON.stringify([values, result.photos.map((photo) => `${photo.id}:${photo.name}`)]);
    setSavedAt("Черновик сохранён");
    try {
      localStorage.removeItem(draftKey);
    } catch {
      setSavedAt("Черновик сохранён");
    }

    return result;
  }

  async function draft(silent = false) {
    if (!draftMode || draftBusy.current || busy) return;

    if (silent && lastDraft.current === JSON.stringify([values, photos.map((photo) => photo.key)])) return;

    draftBusy.current = true;
    setBusy(true);
    try {
      await persistDraft();
      setSavedDraft(null);
      if (!silent) notify({ kind: "success", title: "Черновик сохранён" });
    } catch (error) {
      setSavedAt("Не удалось сохранить черновик");
      if (!silent) notify({ kind: "error", title: error instanceof Error ? error.message : "Не удалось сохранить черновик" });
    } finally {
      draftBusy.current = false;
      setBusy(false);
    }
  }

  autoSave.current = () => {
    if (draftMode) void draft(true);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    if (step === 1)
      setTouched((current) => ({
        ...current,
        title: true,
        description: true,
        categoryId: true,
        region: true,
        cost: true,
        photos: true,
      }));

    if (step === 2)
      setTouched((current) => ({
        ...current,
        wantTypes: true,
        keywords: true,
        targetCategoryIds: true,
        targetLots: true,
      }));

    if (!canContinueLotStep(step, firstValid, wantsValid)) return;

    if (step < 3) {
      setStep((current) => current + 1);

      return;
    }

    if (!canPublish) return;

    setBusy(true);
    try {
      let result: Lot;
      if (draftMode) {
        const draft = await persistDraft();
        result = await submitLotDraft(draft);
      } else if (lot) {
        const wants = formWants(values, categories);
        result = await updateLot(
          lot,
          {
            title: values.title.trim(),
            description: values.description.trim(),
            category_id: Number(values.categoryId),
            region: values.region,
            type: values.type,
            delivery_method: values.delivery,
            estimated_cost: Number(values.cost.replace(",", ".")),
          },
          wants,
          files,
          photoChanges ? photos.map((photo) => photo.kind === "existing" ? photo.photo.id : null) : undefined,
        );
      } else return;

      try {
        localStorage.removeItem(draftKey);
      } catch {
        setSavedAt("");
      }

      onSaved(result);
    } catch (error) {
      notify({
        kind: "error",
        title: error instanceof Error ? error.message : "Не удалось сохранить лот",
        description: !lot && error instanceof ApiError && (error.status === 0 || error.status >= 500)
          ? "Не удалось подтвердить сохранение. Лот мог быть создан; повторная отправка может создать ещё одно объявление."
          : undefined,
      });
      if (error instanceof ApiError && error.status === 401) window.location.assign("/login");

      if (error instanceof ApiError && error.status === 403) window.location.assign("/");
    } finally {
      setBusy(false);
    }
  }

  const canPublish = !busy && firstValid && wantsValid && (dirty || draftMode);

  return (
    <>
      {savedDraft && (
        <section className={styles.draftNotice} aria-label="Сохранённый черновик">
          <p>Есть сохранённый черновик изменений этого лота.</p>
          <button
            type="button"
            onClick={() => {
              setValues(restoreLotDraft(savedDraft, lot));
              setSavedDraft(null);
              setSavedAt("Восстановлен сохранённый текст");
            }}
          >
            Восстановить черновик
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem(draftKey);
                setSavedDraft(null);
              } catch {
                notify({ kind: "error", title: "Не удалось удалить черновик" });
              }
            }}
          >
            Удалить черновик
          </button>
        </section>
      )}
      <LotStepper step={step} />

      <div className={`${styles.layout}${step === 3 ? ` ${styles.reviewLayout}` : ""}`}>
        <form id="lot-form" className={styles.form} noValidate onSubmit={submit}>
          {step === 1 ? (
            <>
              <h2>Основная информация</h2>
              {referenceError && (
                <div className={styles.referenceError} role="status">
                  <p>{referenceError}</p>
                  <button type="button" onClick={() => setReferenceAttempt((value) => value + 1)}>
                    Повторить загрузку
                  </button>
                </div>
              )}
              {field("title", "Название лота", 120)}
              <div className={styles.row}>
                <FormField
                  name="categoryId"
                  label="Категория"
                  maxLength={20}
                  value={values.categoryId}
                  required
                  disabled={busy || !categories.length}
                  error={touched.categoryId ? errors.categoryId : undefined}
                  onChange={(value) => change("categoryId", value)}
                  onBlur={() => touch("categoryId")}
                  options={[
                    { value: "", label: "Выберите категорию" },
                    ...categories.map((item) => ({
                      value: String(item.id),
                      label: item.name,
                      parentValue: item.parentId == null ? undefined : String(item.parentId),
                    })),
                  ]}
                />
                <fieldset className={styles.segmented}>
                  <legend>Тип предложения *</legend>
                  <div className={styles.segments}>
                    {(["PRODUCT", "SERVICE"] as const).map((type) => (
                      <label key={type}>
                        <input
                          type="radio"
                          name="type"
                          checked={values.type === type}
                          disabled={busy}
                          onChange={() => change("type", type)}
                        />
                        <span>{type === "PRODUCT" ? "Товар" : "Услуга"}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              {field("description", "Описание", 1000, true)}
              <p className={styles.count}>{values.description.length} / 1000</p>
              <LotPhotosField
                photos={photos}
                onChange={(selection) => {
                  setPhotos(selection);
                  setEstimatePhotoVersion((version) => version + 1);
                }}
                disabled={busy}
                savedPhotosLocked={Boolean(lot && !draftMode && photos.some((photo) => photo.kind === "existing"))}
                onBlur={() => touch("photos")}
                error={touched.photos ? errors.photos : undefined}
              />
              <div className={styles.row}>
                <FormField
                  name="region"
                  label="Регион"
                  maxLength={120}
                  value={values.region}
                  required
                  disabled={busy || !regions.length}
                  error={touched.region ? errors.region : undefined}
                  onChange={(value) => change("region", value)}
                  onBlur={() => touch("region")}
                  options={[
                    { value: "", label: "Выберите регион" },
                    ...regions.map((region) => ({ value: region, label: region })),
                  ]}
                />
                <FormField
                  name="delivery"
                  label="Способ передачи"
                  maxLength={20}
                  value={values.delivery}
                  required
                  onChange={(value) => {
                    if (value === "BOTH" || value === "DELIVERY" || value === "PICKUP")
                      change("delivery", value);
                  }}
                  onBlur={() => touch("delivery")}
                  disabled={busy}
                  options={[
                    { value: "BOTH", label: "Доставка и самовывоз" },
                    { value: "DELIVERY", label: "Доставка" },
                    { value: "PICKUP", label: "Самовывоз" },
                  ]}
                />
              </div>
              <div className={styles.row}>
                {field("cost", "Оценочная стоимость, ₽", 11)}
                <p className={styles.priceHint}>
                  Не уверены в цене? ИИ-оценка на следующем шаге подскажет рыночный диапазон.
                </p>
              </div>
            </>
          ) : step === 2 ? (
            <>
              <h2>Варианты обмена</h2>
              <p className={styles.hint}>
                Отметьте один или несколько вариантов. Приоритет между ними не задаётся — все
                варианты равнозначны.
              </p>
              <LotWants
                values={values}
                categories={categories}
                userId={user.id}
                disabled={busy}
                savedWants={draftMode ? undefined : lot?.wants}
                onRemoveSaved={(want) => {
                  if (want.id !== undefined) setAttachment({ id: want.id, label: want.keywords || want.target_category?.name || (want.target_lot ? `Лот №${want.target_lot}` : "Рассмотрю ваши варианты") });
                }}
                errors={errors}
                touched={touched}
                keywordQuery={keywordQuery}
                onKeywordQuery={setKeywordQuery}
                query={lotQuery}
                onQuery={setLotQuery}
                onChange={setValues}
                onBlur={touch}
              />

            </>
          ) : (
            <>
              <div className={styles.reviewHeading}>
                <h2>Всё готово к публикации</h2>
                <p className={styles.hint}>Проверьте данные. После отправки лот пройдёт модерацию.</p>
              </div>
              <div className={styles.review}>
                <div className={styles.reviewOverview}>
                  <LotPhotoReview photos={photos} />
                  <div className={styles.reviewSummary}>
                    <h3>{values.title}</h3>
                    <div className={styles.reviewPrice}>
                      <span>Оценочная стоимость</span>
                      <strong>{Number(values.cost.replace(",", ".")).toLocaleString("ru-RU")} ₽</strong>
                    </div>
                    <dl className={styles.reviewFacts}>
                      <div>
                        <dt>Тип предложения</dt>
                        <dd>{values.type === "SERVICE" ? "Услуга" : "Товар"}</dd>
                      </div>
                      <div>
                        <dt>Категория</dt>
                        <dd>{categories.find((category) => category.id === Number(values.categoryId))?.name}</dd>
                      </div>
                      <div>
                        <dt>Регион</dt>
                        <dd>{values.region}</dd>
                      </div>
                      <div>
                        <dt>Способ передачи</dt>
                        <dd>{values.delivery === "BOTH" ? "Доставка и самовывоз" : values.delivery === "DELIVERY" ? "Доставка" : "Самовывоз"}</dd>
                      </div>
                    </dl>
                    <button type="button" className={styles.reviewEdit} disabled={busy} onClick={() => setStep(1)}>
                      Изменить информацию
                      <Icon name="chevron" />
                    </button>
                  </div>
                </div>
                <section className={styles.reviewDescription}>
                  <h3>Описание</h3>
                  <p>{values.description}</p>
                </section>
                <section className={styles.reviewWants}>
                  <div className={styles.reviewWantsHeading}>
                    <h3>
                      <Icon name="swap" />
                      Хочу получить взамен
                    </h3>
                    <button type="button" className={styles.reviewEdit} disabled={busy} onClick={() => setStep(2)}>
                      Изменить
                      <Icon name="chevron" />
                    </button>
                  </div>
                  <ul>
                    {formWants(values, categories).map((want) => (
                      <li
                        key={`${want.want_type}:${want.target_lot ?? want.target_category?.id ?? want.keywords ?? "any"}`}
                      >
                        {want.want_type === "ANY"
                          ? "Готов рассмотреть ваши варианты"
                          : want.keywords ||
                            want.target_category?.name ||
                            (want.target_lot
                              ? targetLotTitles[want.target_lot] ?? `Лот №${want.target_lot}`
                              : "Готов рассмотреть ваши варианты")}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
              <p className={`${styles.hint} ${styles.reviewRules}`}>
                Отправляя лот, вы принимаете
                {" "}
                <Link href="/rules">правила сервиса</Link>
                .
              </p>
            </>
          )}
        </form>
        <aside className={styles.aside}>
          {!lot && step === 1 && (
            <section className={styles.tip}>
              <span className={styles.tipIcon}>
                <Image src="/images/lot-estimate/advice-lightbulb.svg" alt="" width={24} height={24} />
              </span>
              <h2>Совет для хорошего обмена</h2>
              <p>{values.type === "SERVICE" ? "Добавьте 3–5 фото своих предыдущих работ и укажите, что хотели бы получить взамен." : "Добавьте 3–5 фото при хорошем освещении и укажите, что хотели бы получить взамен."}</p>
            </section>
          )}
          {step <= 2 && (
            <LotEstimate
              key={JSON.stringify([values.categoryId, values.region, values.type, values.title, values.description, estimatePhotoVersion])}
              price={Number(values.cost.replace(",", "."))}
              input={{
                categoryId: Number(values.categoryId), region: values.region, type: values.type, title: values.title,
                description: values.description, lotId: lot?.id,
                photoIds: estimatePhotos.flatMap((photo) => photo.kind === "existing" ? [photo.photo.id] : []),
                photos: estimatePhotos.flatMap((photo) => photo.kind === "file" ? [photo.file] : []),
              }}
              enabled={estimateReady}
              disabled={busy}
              onApply={(price) => change("cost", price.toFixed(2))}
            />
          )}
          <section className={styles.actions}>
            <button
              type="submit"
              form="lot-form"
              className={styles.primary}
              disabled={
                step === 3 ? !canPublish : busy || !canContinueLotStep(step, firstValid, wantsValid)
              }
            >
              {submitting ? "Отправляем…" : step === 3 ? "Отправить на модерацию" : "Продолжить"}
              <Icon name="arrow" />
            </button>
            {step > 1 && (
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => setStep((value) => value - 1)}
              >
                <Icon name="back" />
                Назад
              </button>
            )}
            {draftMode && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void draft()}>Сохранить черновик</button>}
            {lot && !draftMode && step === 3 && !dirty && (
              <p role="status">Внесите изменения, чтобы отправить лот на модерацию.</p>
            )}
            {draftMode && (
              <p aria-live="polite">
                {savedAt || "Черновик автоматически сохраняется каждые 30 секунд"}
              </p>
            )}

          </section>
        </aside>
      </div>
      {lot && attachment && <LotAttachmentDialog
        lot={lot}
        attachment={attachment}
        onClose={() => setAttachment(null)}
        onRemoved={(next) => {
          const want = lot.wants.find((item) => item.id === attachment.id);
          if (want) {
            const nextValues = removeWantFromValues(valuesRef.current, want);
            setValues(nextValues);
            setSavedDraft((current) => current ? removeWantFromValues(current, want) : null);
          }

          setLot(next);
          setAttachmentsChanged(true);
          setAttachment(null);
        }}
      />}
    </>
  );
}

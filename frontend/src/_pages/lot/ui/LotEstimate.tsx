import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import styles from "./LotEstimate.module.scss";
import { pricePosition, priceVerdict } from "../model/estimate";

import type { LotEstimateInput, LotEstimateResult } from "@/src/entities/lot";
import type { CSSProperties } from "react";

import { estimateLot } from "@/src/entities/lot";
import { ApiError } from "@/src/shared/api/client";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";

type EstimateStyle = CSSProperties & { "--price-position": string };

const format = (price: number) => price.toLocaleString("ru-RU");
const sourceLabels = {
  SITE: "По данным сервиса",
  HYBRID: "Данные сервиса и рыночные предложения",
  WEB: "По рыночным предложениям",
  INSUFFICIENT: "Недостаточно данных",
} as const;

function estimateStatus(result: LotEstimateResult): string {
  if (result.aiStatus === "UNCONFIGURED") return "ИИ-оценка пока не подключена. Использованы доступные данные сервиса.";

  if (result.aiStatus === "UNAVAILABLE") return "ИИ-сервис временно недоступен. Использованы доступные данные сервиса.";

  if (result.searchStatus === "UNAVAILABLE") return "Не удалось получить данные рыночного поиска.";

  if (result.searchStatus === "NO_VERIFIED_RESULTS") return "Рыночный поиск не нашёл аналогов с подтверждённой ценой.";

  return "";
}

export function LotEstimate({ price, input, enabled, disabled, onApply }: {
  price: number;
  input: LotEstimateInput;
  enabled: boolean;
  disabled: boolean;
  onApply: (price: number) => void;
}) {
  const [result, setResult] = useState<LotEstimateResult>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const { notify } = useToast();

  useEffect(() => () => request.current?.abort(), []);

  async function load() {
    if (!enabled || disabled || request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    setResult(undefined);
    try {
      const estimate = await estimateLot(input, controller.signal);
      if (!controller.signal.aborted) setResult(estimate);
    } catch (failure) {
      if (controller.signal.aborted) return;

      const message = failure instanceof Error ? failure.message : "Не удалось получить оценку стоимости.";
      setError(message);
      notify({ kind: "error", title: message });
      if (failure instanceof ApiError && failure.status === 401) window.location.assign("/login");

      if (failure instanceof ApiError && failure.status === 403) window.location.assign("/");
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
  }

  const estimate = result && result.recommended !== null ? result : null;
  const hasPrice = Number.isFinite(price) && price > 0;
  const status = result ? estimateStatus(result) : "";
  const style: EstimateStyle = { "--price-position": `${estimate && hasPrice ? pricePosition(price, estimate) : 50}%` };

  return (
    <section className={styles.card} aria-labelledby="lot-estimate-heading" aria-busy={loading}>
      <div className={styles.heading}>
        <span className={styles.spark} aria-hidden="true">
          <Image src="/images/lot-estimate/spark-circle.svg" alt="" width={28} height={28} />
          <Image src="/images/lot-estimate/spark.svg" alt="" width={14.4} height={14.4} />
        </span>
        <h2 id="lot-estimate-heading">ИИ-оценка</h2>
      </div>
      <div className={styles.body}>
        {loading ? <p className={styles.notice} role="status">Анализируем лот и ищем аналоги. Это может занять больше минуты.</p> : error ? <p className={styles.notice} role="status">{error}</p> : result ? (
          <>
            <p className={styles.caption}>{result.aiStatus === "USED" && "ИИ-анализ · "}{sourceLabels[result.source]}</p>
            {estimate ? (
              <>
                <strong className={styles.price}>{format(estimate.recommended)} ₽</strong>
                <p className={styles.rangeText}>Рыночный диапазон {format(estimate.minimum)} – {format(estimate.maximum)} ₽</p>
                {hasPrice && (
                  <>
                    <div className={styles.range} style={style} role="img" aria-label={`Ваша оценка ${format(price)} рублей. Рыночный диапазон от ${format(estimate.minimum)} до ${format(estimate.maximum)} рублей.`}>
                      <span className={styles.track} />
                      <span className={styles.market} />
                      <span className={styles.marker} />
                      <span className={styles.yourPrice}>Ваша: {format(price)}</span>
                    </div>
                    <p className={styles.verdict}>
                      <span className={styles.check} aria-hidden="true" />
                      {priceVerdict(price, estimate)}
                    </p>
                  </>
                )}
                <button type="button" className={styles.primary} disabled={disabled || estimate.recommended === price} onClick={() => onApply(estimate.recommended)}>
                  {estimate.recommended === price ? "Рекомендация принята" : "Применить стоимость"}
                </button>
              </>
            ) : <p className={styles.notice}>{result.explanation}</p>}
            {status && <p className={styles.notice} role="status">{status}</p>}
            <div className={styles.details}>
              {result.product && <strong>{result.product}</strong>}
              {result.characteristics.length > 0 && <p>{result.characteristics.join(" · ")}</p>}
              {result.condition && <p>{result.condition}</p>}
              <p>Лоты сервиса: {result.internalSampleCount} · Рыночные предложения: {result.externalSampleCount}</p>
              {estimate && <p>{result.explanation}</p>}
              {result.externalSources.length > 0 && (
                <details>
                  <summary>Рыночные источники ({result.externalSources.length})</summary>
                  <ul className={styles.sources}>
                    {result.externalSources.map((source) => (
                      <li key={source.url}>
                        <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                        <span>{format(source.price)} ₽</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </>
        ) : <p className={styles.notice}>{enabled ? "Узнайте рекомендуемую стоимость по похожим лотам и актуальным предложениям." : "Заполните основные данные лота и добавьте фотографии."}</p>}
        {!loading && (
          <button type="button" className={result ? styles.secondary : styles.primary} disabled={!enabled || disabled} onClick={() => void load()}>
            {result ? "Повторить оценку" : error ? "Повторить попытку" : "Получить ИИ-оценку"}
          </button>
        )}
        <p className={styles.disclaimer}>Для анализа в ИИ-сервис передаются описание и до трёх фотографий. При недостатке аналогов выполняется поиск в интернете. Итоговую стоимость указываете вы.</p>
      </div>
    </section>
  );
}

"use client";

import Image from "next/image";
import { useId, useState } from "react";

import styles from "./RatingPicker.module.scss";

import { Icon } from "@/src/shared/ui/icon";

const scores = [1, 2, 3, 4, 5];

export function RatingPicker({ rating, onChange, disabled, label = "Ваша оценка" }: {
  rating: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label?: string;
}) {
  const name = useId();
  const [hover, setHover] = useState<number>();

  return (
    <fieldset className={styles.rating} disabled={disabled}>
      <legend>{label}</legend>
      <div className={styles.stars} onPointerLeave={() => setHover(undefined)}>
        {scores.map((score) => (
          <label className={styles.star} key={score} onPointerEnter={() => setHover(score)}>
            <input
              type="radio"
              name={name}
              value={score}
              checked={rating === score}
              onChange={() => onChange(score)}
              aria-label={`Оценка ${score} из 5`}
              required
            />
            <span aria-hidden="true">
              {score <= (hover ?? rating)
                ? <Icon name="star" />
                : <Image src="/images/offers/review-star.svg" alt="" width={28} height={28} />}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

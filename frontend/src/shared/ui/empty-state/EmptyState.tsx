import Link from "next/link";

import styles from "./EmptyState.module.scss";

import type { IconName } from "@/src/shared/ui/icon";

import { Icon } from "@/src/shared/ui/icon";

type EmptyStateAction = { label: string } & (
  { href: string } | { onClick: () => void; disabled?: boolean }
);

type Props = {
  title: string;
  description?: string;
  icon: IconName;
  action?: EmptyStateAction;
  compact?: boolean;
  heading?: "h2" | "h3";
};

export function EmptyState({ title, description, icon, action, compact, heading: Heading = "h3" }: Props) {
  return (
    <div className={`${styles.card}${compact ? ` ${styles.compact}` : ""}`}>
      <span className={styles.icon}>
        <Icon name={icon} />
      </span>
      <div className={styles.copy} role="status">
        <Heading className={styles.title}>{title}</Heading>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {action && ("href" in action ? (
        <Link className={styles.action} href={action.href}>
          {action.label}
          <Icon name="arrow" />
        </Link>
      ) : (
        <button className={styles.action} type="button" onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </button>
      ))}
    </div>
  );
}

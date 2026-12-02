"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import styles from "./SiteHeader.module.scss";
import { headerSelection } from "../model/navigation";

import { useDismissable } from "@/src/shared/lib/use-dismissable";
import { Icon } from "@/src/shared/ui/icon";

type Props = { authenticated: boolean; ownLot: boolean };

type Selection = { faq: boolean; lots: boolean; catalog?: boolean; offers?: boolean; chats?: boolean };

function NavigationItems({ authenticated, selected, onNavigate }: {
  authenticated: boolean;
  selected: Selection;
  onNavigate?: () => void;
}) {
  return (
    <>
      <Link href="/catalog" data-label="Каталог" aria-current={selected.catalog ? "page" : undefined} onClick={onNavigate}>
        <span>Каталог</span>
      </Link>
      {authenticated && (
        <>
          <Link href="/profile" data-label="Мои лоты" aria-current={selected.lots ? "page" : undefined} onClick={onNavigate}>
            <span>Мои лоты</span>
          </Link>
          <Link href="/offers" data-label="Предложения" aria-current={selected.offers ? "page" : undefined} onClick={onNavigate}>
            <span>Предложения</span>
          </Link>
          <Link href="/chats" data-label="Чаты" aria-current={selected.chats ? "page" : undefined} onClick={onNavigate}>
            <span>Чаты</span>
          </Link>
        </>
      )}
      <Link href="/faq" data-label="FAQ" aria-current={selected.faq ? "page" : undefined} onClick={onNavigate}>
        <span>FAQ</span>
      </Link>
      {!authenticated && <span>Документация</span>}
    </>
  );
}

export function HeaderNavigationLinks({
  authenticated,
  selected = { faq: false, lots: false, catalog: false },
}: {
  authenticated: boolean;
  selected?: Selection;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismissable<HTMLDivElement>(open, close);

  return (
    <>
      <nav className={styles.nav} aria-label="Основная навигация">
        <NavigationItems authenticated={authenticated} selected={selected} />
      </nav>
      <div ref={ref} className={styles.mobileNav}>
        <button
          className={styles.mobileNavButton}
          type="button"
          aria-label="Разделы сайта"
          aria-expanded={open}
          aria-controls="header-mobile-navigation"
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? "close" : "menu"} />
        </button>
        <nav className={styles.mobileNavPanel} id="header-mobile-navigation" aria-label="Разделы сайта" hidden={!open}>
          <NavigationItems authenticated={authenticated} selected={selected} onNavigate={close} />
        </nav>
      </div>
    </>
  );
}

export function HeaderNavigation({ authenticated, ownLot }: Props) {
  const pathname = usePathname();
  const search = useSearchParams();

  return (
    <HeaderNavigationLinks
      authenticated={authenticated}
      selected={{
        ...headerSelection(pathname, search.get("section"), authenticated, ownLot),
        offers: pathname === "/offers" || pathname.startsWith("/offers/"),
        chats: pathname === "/chats" || pathname.startsWith("/chats/"),
        catalog: pathname === "/catalog" || pathname === "/recommendations",
      }}
    />
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { ChatList } from "./ChatList";
import { ChatThread } from "./ChatThread";
import styles from "./ChatWorkspace.module.scss";
import { useChatAccess } from "../model/use-chat-access";
import { useChatLot, useChatLotUpdates } from "../model/use-chat-lot";
import { useChatOffer } from "../model/use-chat-offer";
import { useChatAlerts, useChats } from "../model/use-chats";

import { describeChat, getChatLot, unreadCount } from "@/src/entities/chat";
import { useSession } from "@/src/entities/session";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { SiteFooter, SiteHeader } from "@/src/widgets/site-chrome";

function Failure({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className={styles.emptyState} role="status">
      <h2>Не удалось открыть чаты</h2>
      <p>{error}</p>
      <button className={styles.secondary} type="button" onClick={retry}>Повторить</button>
    </div>
  );
}

function Workspace({ account }: { account: number }) {
  const router = useRouter();
  const { user } = useSession();
  const params = useSearchParams();
  const { chats, failure, retry } = useChats(account);
  const [search, setSearch] = useState("");
  const [defaultChats, setDefaultChats] = useState<{ active?: string; archive?: string }>({});
  const requested = params.get("chat");
  const offerId = requested ? null : params.get("offer");
  const lotId = requested || offerId ? null : params.get("lot");
  const fixturePartner = lotId ? getChatLot(lotId)?.partner.id : undefined;
  const byLot = lotId ? chats?.find((chat) => chat.lot.id === lotId && (!fixturePartner || chat.partner.id === fixturePartner)) : undefined;
  const { result, retry: retryLot } = useChatLot(account, user?.status === "FROZEN" ? null : lotId, byLot);
  const byId = requested ? chats?.find((chat) => chat.id === requested) : byLot;
  const folderKey = params.get("folder") === "archive" ? "archive" : "active";
  const defaultFolder = chats?.filter((chat) => describeChat(chat).archived === (folderKey === "archive"));
  const defaultChat = defaultFolder?.find((chat) => chat.id === defaultChats[folderKey]) ?? defaultFolder?.[0];
  const defaultId = defaultChat?.id;
  const offer = useChatOffer(account, offerId, (byId ?? (!requested && !lotId && !offerId ? defaultChat : undefined))?.offer?.reference);
  const explicit = offerId ? chats?.find((chat) => chat.id === offer.chatId) : byId;
  const archived = explicit ? describeChat(explicit).archived : params.get("folder") === "archive";
  const folder = chats?.filter((chat) => describeChat(chat).archived === archived) ?? [];
  const selected = explicit ?? (lotId ? result?.chat : !requested && !offerId ? defaultChat : undefined);
  const saved = selected && chats?.some((chat) => chat.id === selected.id) ? selected : undefined;
  const mobileOpen = Boolean(requested || lotId || offerId);

  useChatLotUpdates(account, saved);
  useChatAlerts(chats, selected?.id, mobileOpen);
  useEffect(() => {
    if (requested || lotId || offerId || !defaultId) return;

    setDefaultChats((current) => current[folderKey] === defaultId ? current : { ...current, [folderKey]: defaultId });
  }, [defaultId, folderKey, lotId, offerId, requested]);

  useEffect(() => {
    if (chats && requested && !explicit) router.replace("/");
    else if (chats && lotId && user?.status === "FROZEN" && !byLot) router.replace("/chats");
  }, [chats, requested, explicit, router, lotId, byLot, user?.status]);

  if (failure && !chats) return <Failure error={failure} retry={retry} />;

  if (result?.error) return <Failure error={result.error} retry={retryLot} />;

  if (offer.error) return <Failure error={offer.error} retry={offer.retry} />;

  if (!chats || (mobileOpen && !selected)) return <Loading label="Загружаем чаты…" />;

  if (!chats.length && !selected) return (
    <section className={styles.emptyState}>
      <span className={styles.emptyIcon}>
        <Icon name="chat" />
      </span>
      <h2>У вас пока нет чатов</h2>
      <p>Откройте лот и напишите владельцу, чтобы начать переписку.</p>
      <Link href="/catalog" className={styles.primary}>
        Найти обмен
        <Icon name="arrow" />
      </Link>
    </section>
  );

  return (
    <div className={styles.workspace} data-mobile-open={mobileOpen}>
      <ChatList
        chats={folder}
        selected={selected?.id}
        archived={archived}
        search={search}
        unread={chats.reduce((total, chat) => total + unreadCount(chat), 0)}
        onSearch={setSearch}
      />
      {selected ? (
        <ChatThread
          key={selected.id}
          account={account}
          chat={selected}
          messageId={params.get("message") ?? undefined}
          mobileOpen={mobileOpen}
          backHref={archived ? "/chats?folder=archive" : "/chats"}
        />
      ) : (
        <div className={styles.noSelection}>
          <span className={styles.emptyIcon}>
            <Icon name="chat" />
          </span>
          <p>{archived ? "В архиве пока нет переписок." : "Начните новую переписку из каталога."}</p>
          {!archived && <Link href="/catalog" className={styles.secondary}>Найти обмен</Link>}
        </div>
      )}
    </div>
  );
}

export function ChatsPage() {
  const { account, error, retry } = useChatAccess();

  return (
    <div className="sitePage">
      <SiteHeader />
      <main className={styles.main}>
        <Breadcrumbs items={[{ label: "Личный кабинет", href: "/profile" }, { label: "Чаты" }]} />
        <h1 className={styles.heading}>Чаты</h1>
        {account ? <Workspace account={account} key={account} /> : error ? (
          <Failure error={error} retry={retry} />
        ) : <Loading label="Загружаем чаты…" />}
      </main>
      <SiteFooter />
    </div>
  );
}

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { ChatList } from "./ChatList";
import { ChatThread } from "./ChatThread";
import styles from "./ChatWorkspace.module.scss";
import { useChatAccess } from "../model/use-chat-access";
import { useChatLot } from "../model/use-chat-lot";
import { useChatOffer } from "../model/use-chat-offer";
import { useChats } from "../model/use-chats";

import type { Chat } from "@/src/entities/chat";

import { describeChat, getServerChat } from "@/src/entities/chat";
import { useSession } from "@/src/entities/session";
import { subscribeAccountEvents } from "@/src/shared/api/account-events";
import { ApiError } from "@/src/shared/api/client";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { EmptyState } from "@/src/shared/ui/empty-state";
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
  const [search, setSearch] = useState("");
  const [preservedChat, setPreservedChat] = useState<Chat>();
  const requested = params.get("chat");
  const offerId = requested ? null : params.get("offer");
  const lotId = requested || offerId ? null : params.get("lot");
  const archived = params.get("folder") === "archive";
  const { chats, failure, retry, hasMore, next, unread } = useChats(account, search, archived);
  const { result, retry: retryLot } = useChatLot(account, lotId);
  const offer = useChatOffer(account, offerId);
  const directId = requested ?? offer.chatId ?? (result?.chat && /^[1-9]\d*$/.test(result.chat.id) ? result.chat.id : undefined);
  const [direct, setDirect] = useState<{ id: string; chat: Awaited<ReturnType<typeof getServerChat>> }>();
  const [directFailure, setDirectFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!directId) return;

    if (!/^[1-9]\d*$/.test(directId)) {
      router.replace("/");

      return;
    }

    let active = true;

    function load() {
      if (!directId) return;

      void getServerChat(directId, account).then((chat) => {
        if (active) {
          setDirect({ id: directId, chat });
          setDirectFailure("");
        }
      }).catch((failure: unknown) => {
        if (!active) return;

        if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) router.replace(failure.status === 401 ? "/login" : "/");
        else setDirectFailure(failure instanceof Error ? failure.message : "Не удалось открыть переписку");
      });
    }

    load();
    const unsubscribe = subscribeAccountEvents(load);

    return () => {
      active = false;
      unsubscribe();
    };
  }, [account, directId, router, attempt]);
  const selected = directId ? direct?.id === directId ? direct.chat : undefined : lotId ? result?.chat : offerId ? undefined : preservedChat ?? chats?.[0];
  useEffect(() => {
    if (!directId || !selected?.archived || archived) return;

    const query = new URLSearchParams(params.toString());
    query.set("folder", "archive");
    router.replace(`/chats?${query.toString()}`, { scroll: false });
  }, [archived, directId, params, router, selected?.archived]);
  const mobileOpen = Boolean(requested || lotId || offerId);
  const folder = chats ?? [];
  if (directFailure) return <Failure error={directFailure} retry={() => setAttempt((value) => value + 1)} />;

  if (lotId && user?.status === "FROZEN" && result?.chat && !directId) router.replace("/chats");

  if (failure && !chats) return <Failure error={failure} retry={retry} />;

  if (result?.error) return <Failure error={result.error} retry={retryLot} />;

  if (offer.error) return <Failure error={offer.error} retry={offer.retry} />;

  if ((!chats && !search.trim() && !archived && !preservedChat) || (mobileOpen && !selected)) return <Loading label="Загружаем чаты…" />;

  if (!folder.length && !selected && !search.trim() && !archived) return (
    <EmptyState
      heading="h2"
      title="У вас пока нет чатов"
      description="Откройте лот и напишите владельцу, чтобы начать переписку."
      icon="chat"
      action={{ label: "Найти обмен", href: "/catalog" }}
    />
  );

  return (
    <div className={styles.workspace} data-mobile-open={mobileOpen}>
      <ChatList
        chats={folder}
        selected={selected?.id}
        archived={archived}
        onFolderChange={() => {
          if (selected) setPreservedChat(selected);
        }}
        search={search}
        unread={unread}
        hasMore={hasMore}
        loading={!chats}
        onNext={next}
        onSearch={setSearch}
      />
      {selected ? (
        <ChatThread
          key={`${selected.id}:${params.get("message") ?? ""}`}
          account={account}
          chat={selected}
          messageId={params.get("message") ?? undefined}
          mobileOpen={mobileOpen}
          backHref={selected && describeChat(selected).archived ? "/chats?folder=archive" : "/chats"}
        />
      ) : (
        <div className={styles.noSelection}>
          {!chats ? <Loading compact label="Загружаем чаты…" /> : <EmptyState
            compact
            title={search.trim() ? "Ничего не найдено." : archived ? "В архиве пока нет переписок." : "Начните новую переписку из каталога."}
            icon={search.trim() ? "search" : "chat"}
            action={search.trim() ? { label: "Сбросить поиск", onClick: () => setSearch("") } : !archived ? { label: "Найти обмен", href: "/catalog" } : undefined}
          />}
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

import Link from "next/link";

import styles from "./ChatWorkspace.module.scss";
import { chatListTime } from "../model/chat-time";

import type { Chat } from "@/src/entities/chat";

import { messagePreview, unreadCount } from "@/src/entities/chat";
import { Avatar } from "@/src/shared/ui/avatar";
import { Icon } from "@/src/shared/ui/icon";

export function ChatList({ chats, selected, archived, search, unread, onSearch }: {
  chats: Chat[];
  selected?: string;
  archived: boolean;
  search: string;
  unread: number;
  onSearch: (value: string) => void;
}) {
  const query = search.trim().toLocaleLowerCase("ru-RU");
  const visible = chats.filter((chat) => [
    chat.partner.name, chat.lot.title,
    ...chat.offer?.myLots.map((lot) => lot.title) ?? [],
    ...chat.offer?.partnerLots.map((lot) => lot.title) ?? [],
  ].some((value) => value.toLocaleLowerCase("ru-RU").includes(query)));

  return (
    <aside className={styles.sidebar} aria-label="Список переписок">
      <div className={styles.listHeader}>
        <div className={styles.listTitle}>
          <h2>Сообщения</h2>
          {unread > 0 && <span className={styles.unreadTotal} aria-label={`Непрочитанных сообщений: ${unread}`}>{unread}</span>}
        </div>
        <label className={styles.search}>
          <Icon name="search" />
          <input
            type="search"
            aria-label="Поиск по чатам"
            placeholder="Поиск по чатам"
            value={search}
            maxLength={100}
            onChange={(event) => onSearch(event.currentTarget.value)}
          />
        </label>
        <nav className={styles.folders} aria-label="Папки переписок">
          <Link href="/chats" scroll={false} aria-current={archived ? undefined : "page"}>Активные</Link>
          <Link href="/chats?folder=archive" scroll={false} aria-current={archived ? "page" : undefined}>Архив</Link>
        </nav>
      </div>
      {visible.length ? (
        <ul className={styles.chatList}>
          {visible.map((chat) => {
            const last = chat.messages.at(-1);
            const titles = [...new Set([chat.lot, ...chat.offer?.partnerLots ?? [], ...chat.offer?.myLots ?? []].map((lot) => lot.title))].join(" · ");
            const count = unreadCount(chat);

            return (
              <li key={chat.id}>
                <Link
                  href={`/chats?chat=${encodeURIComponent(chat.id)}${archived ? "&folder=archive" : ""}`}
                  scroll={false}
                  className={styles.chatLink}
                  aria-current={selected === chat.id ? "page" : undefined}
                >
                  <Avatar name={chat.partner.name} src={chat.partner.avatar} small />
                  <div className={styles.chatCopy}>
                    <strong>{chat.partner.name}</strong>
                    <span className={styles.titles} title={titles}>{titles}</span>
                    <span className={styles.preview}>{messagePreview(last)}</span>
                  </div>
                  <div className={styles.chatMeta}>
                    {last && <time dateTime={new Date(last.at).toISOString()}>{chatListTime(last.at)}</time>}
                    {count > 0 && <span className={styles.unreadDot} aria-label={`Непрочитанных сообщений: ${count}`} />}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.listEmpty} role="status">{query ? "Ничего не найдено." : archived ? "В архиве пока нет чатов." : "Активных чатов пока нет."}</p>
      )}
    </aside>
  );
}

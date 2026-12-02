import { initialChats } from "../model/fixtures";
import { canPropose, describeChat } from "../model/status";

import type { Chat, ChatAction, ChatLot, ChatMessage } from "../model/chat";

const storeName = "conversations";
const changedEvent = "exchange:chats-changed";
const channelName = "exchange.chats.v1";
const storageError = "Не удалось открыть переписки. Попробуйте ещё раз.";

type StoredChat = { account: number; chat: Chat };

type Update = (chat: Chat | undefined) => Chat | undefined;

let databaseRequest: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (databaseRequest) return databaseRequest;

  databaseRequest = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(channelName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: ["account", "chat.id"] })
        .createIndex("account", "account");
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        databaseRequest = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(new Error(storageError));
  }).catch((cause: unknown) => {
    databaseRequest = undefined;
    throw cause;
  });

  return databaseRequest;
}

export async function listChats(account: number): Promise<Chat[]> {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request: IDBRequest<StoredChat[]> = transaction.objectStore(storeName).index("account").getAll(account);
    request.onsuccess = () => {
      const chats = new Map(initialChats.map((chat) => [chat.id, chat]));
      for (const { chat } of request.result) chats.set(chat.id, chat);

      resolve([...chats.values()].sort((left, right) =>
        (right.messages.at(-1)?.at ?? 0) - (left.messages.at(-1)?.at ?? 0),
      ));
    };
    request.onerror = () => reject(new Error(storageError));
  });
}

function publishChange(account: number) {
  window.dispatchEvent(new CustomEvent(changedEvent, { detail: account }));
  if (typeof BroadcastChannel === "undefined") return;

  const channel = new BroadcastChannel(channelName);
  channel.postMessage(account);
  channel.close();
}

export function subscribeToChats(account: number, listener: () => void): () => void {
  const channel = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(channelName);

  function onLocalChange(event: Event) {
    if (event instanceof CustomEvent && event.detail === account) listener();
  }

  window.addEventListener(changedEvent, onLocalChange);
  window.addEventListener("focus", listener);
  channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.data === account) listener();
  });

  return () => {
    channel?.close();
    window.removeEventListener(changedEvent, onLocalChange);
    window.removeEventListener("focus", listener);
  };
}

async function updateChat(account: number, id: string, update: Update): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request: IDBRequest<StoredChat | undefined> = store.get([account, id]);
    let changed = false;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        const current = request.result?.chat ?? initialChats.find((item) => item.id === id);
        const chat = update(current);
        if (!chat || chat === current) return;

        store.put({ account, chat } satisfies StoredChat);
        changed = true;
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.onabort = () => reject(failure ?? new Error("Не удалось сохранить изменения. Попробуйте ещё раз."));
    transaction.oncomplete = () => {
      if (changed) publishChange(account);

      resolve();
    };
  });
}

function systemMessage(text: string): ChatMessage {
  return { id: crypto.randomUUID(), author: "system", text, photos: [], at: Date.now() };
}

export function sendMessage(account: number, draft: Chat, message: ChatMessage) {
  return updateChat(account, draft.id, (current = draft) => {
    if (describeChat(current).archived) throw new Error("Эта переписка перенесена в архив.");

    const pendingReply = current.reply && !current.pendingReply
      ? {
        id: crypto.randomUUID(), author: "partner" as const, text: current.reply, photos: [],
        at: Date.now() + 2300,
      }
      : current.pendingReply;

    return {
      ...current, messages: [...current.messages, message], pendingReply,
      reply: undefined,
    };
  });
}

export function deliverReply(account: number, id: string) {
  return updateChat(account, id, (chat) => {
    if (!chat?.pendingReply || chat.pendingReply.at > Date.now()) return chat;

    const { pendingReply, ...rest } = chat;

    return describeChat(chat).archived ? rest : { ...rest, messages: [...rest.messages, pendingReply] };
  });
}

export function markChatRead(account: number, id: string, through: number) {
  return updateChat(account, id, (chat) =>
    chat && through > chat.readThrough ? { ...chat, readThrough: through } : chat,
  );
}

export function updateChatLot(account: number, id: string, lot: ChatLot | null) {
  return updateChat(account, id, (chat) => {
    if (!chat) return chat;

    const updated = lot ?? { ...chat.lot, status: "DELETED" };
    if (chat.lot.status === updated.status && chat.lot.title === updated.title &&
      chat.lot.image === updated.image && chat.lot.cost === updated.cost) return chat;

    const next = { ...chat, lot: updated };
    if (chat.offer?.reference && chat.lot.cost === undefined && updated.cost !== undefined) return next;

    const text = chat.lot.status === updated.status
      ? "Владелец обновил информацию о лоте."
      : updated.status === "ACTIVE"
        ? "Лот снова активен."
        : describeChat({ ...next, offer: undefined }).label;

    return { ...next, messages: [...chat.messages, systemMessage(text)] };
  });
}

export function proposeExchange(account: number, id: string, lots: ChatLot[]) {
  return updateChat(account, id, (chat) => {
    if (!chat || !canPropose(chat) || !lots.length || lots.some((lot) => lot.status !== "ACTIVE"))
      throw new Error("Сейчас нельзя отправить предложение по этому лоту.");

    return {
      ...chat, resumed: false,
      offer: {
        direction: "outgoing", status: "pending", myLots: lots, partnerLots: [chat.lot],
        selfConfirmed: false, partnerConfirmed: false,
      },
      messages: [...chat.messages, systemMessage("Вы отправили предложение обмена.")],
    };
  });
}

export function linkChatOffer(account: number, draft: Chat, message: string | null, createdAt?: string) {
  return updateChat(account, draft.id, (current) => {
    const offer = draft.offer;
    if (!offer) return current;

    const previous = current?.offer;
    const sameOffer = previous?.reference === offer.reference;
    if (sameOffer && previous?.status === offer.status && previous?.selfConfirmed === offer.selfConfirmed &&
      previous?.partnerConfirmed === offer.partnerConfirmed) return current;

    const base = current ?? draft;
    const introId = `offer-${offer.reference}`;
    const intro: ChatMessage[] = message && !base.messages.some((item) => item.id === introId)
      ? [{ id: introId, author: offer.direction === "incoming" ? "partner" : "self", text: message, photos: [], at: createdAt ? Date.parse(createdAt) : Date.now() }]
      : [];

    const next = {
      ...base, offer, resumed: sameOffer && base.resumed,
      lot: current ? { ...current.lot, title: draft.lot.title } : draft.lot,
    };

    const status = describeChat(next).label;

    return { ...next, messages: [...base.messages, ...intro, systemMessage(status)].sort((left, right) => left.at - right.at) };
  });
}

export function changeChatOffer(account: number, id: string, action: ChatAction) {
  return updateChat(account, id, (chat) => {
    if (!chat?.offer || (chat.offer.reference && action !== "resume") || !describeChat(chat).actions.includes(action))
      throw new Error("Состояние обмена изменилось. Проверьте детали.");

    const offer = { ...chat.offer };
    let text: string;
    switch (action) {
      case "accept":
        offer.status = "accepted";
        text = "Вы приняли предложение обмена.";
        break;
      case "reject":
        offer.status = "rejected";
        text = "Вы отклонили предложение обмена.";
        break;
      case "cancel":
      case "fail":
        offer.status = "cancelled";
        text = "Вы отменили обмен.";
        break;
      case "confirm":
        offer.selfConfirmed = true;
        offer.status = offer.partnerConfirmed ? "completed" : "accepted";
        text = offer.partnerConfirmed ? "Оба участника подтвердили обмен." : "Вы подтвердили, что обмен состоялся.";
        break;
      case "resume":
        text = "Вы возобновили переписку.";
        break;
    }

    return {
      ...chat, offer, resumed: action === "resume",
      messages: [...chat.messages, systemMessage(text)],
    };
  });
}

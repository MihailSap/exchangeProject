import {
  availableComplaintActions, complaintCommentError, complaintPhotoError, complaintReasons, COMPLAINT_COMMENT_LIMIT, WARNING_RETENTION_TIME,
} from "../model/complaint";
import { initialComplaints } from "../model/fixtures";

import type { Complaint, ComplaintDecision, ComplaintInput, ComplaintWarning } from "../model/complaint";

const databaseName = "exchange.complaints.v1";
const eventName = "exchange:complaints";
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const complaints = request.result.createObjectStore("complaints", { keyPath: "id" });
      complaints.createIndex("reporter", "reporter.id");
      initialComplaints().forEach((complaint) => complaints.add(complaint));
      const warnings = request.result.createObjectStore("warnings", { keyPath: "id" });
      warnings.createIndex("recipient", "recipientId");
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
    request.onerror = () => {
      database = undefined;
      reject(new Error("Не удалось открыть хранилище жалоб"));
    };
  });

  return database;
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Не удалось загрузить данные жалоб"));
  });
}

function completion(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(new Error("Не удалось сохранить данные жалобы"));
  });
}

function publish() {
  window.dispatchEvent(new Event(eventName));
  if (typeof BroadcastChannel === "undefined") return;

  const channel = new BroadcastChannel(eventName);
  channel.postMessage(null);
  channel.close();
}

export function subscribeComplaints(listener: () => void) {
  const channel = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(eventName);
  if (channel) channel.onmessage = listener;

  window.addEventListener(eventName, listener);

  return () => {
    window.removeEventListener(eventName, listener);
    channel?.close();
  };
}

export async function listComplaints(): Promise<Complaint[]> {
  const db = await openDatabase();
  const items = await requestResult(db.transaction("complaints").objectStore("complaints").getAll()) as Complaint[];

  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function submitComplaint(input: ComplaintInput) {
  if (!complaintReasons.some(({ value }) => value === input.reason)) throw new Error("Выберите причину жалобы");

  if (input.reporter.id === input.target.subject.id) throw new Error("Нельзя подать жалобу на себя");

  const validation = complaintCommentError(input.reason, input.comment) || complaintPhotoError(input.photos);
  if (validation) throw new Error(validation);

  const db = await openDatabase();
  const transaction = db.transaction("complaints", "readwrite");
  const store = transaction.objectStore("complaints");
  const previous = await requestResult(store.index("reporter").getAll(input.reporter.id)) as Complaint[];
  if (previous.some((item) => item.status === "PENDING" && item.target.type === input.target.type && item.target.id === input.target.id && item.reason === input.reason))
    throw new Error("Жалоба с этой причиной уже находится на рассмотрении");

  if (previous.filter((item) => item.createdAt > Date.now() - 86400_000).length >= 10)
    throw new Error("Достигнут лимит жалоб за сутки");

  const done = completion(transaction);
  store.add({ ...input, comment: input.comment.trim(), id: crypto.randomUUID(), createdAt: Date.now(), status: "PENDING" });
  await done;
  publish();
}

export async function resolveComplaint(id: string, decision: ComplaintDecision) {
  const db = await openDatabase();
  const transaction = db.transaction(["complaints", "warnings"], "readwrite");
  const store = transaction.objectStore("complaints");
  const complaint = await requestResult(store.get(id)) as Complaint | undefined;
  if (!complaint || complaint.status !== "PENDING") throw new Error("Жалоба уже рассмотрена или недоступна");

  const allowed = availableComplaintActions(complaint.target.type);
  if (decision.note.length > COMPLAINT_COMMENT_LIMIT) throw new Error("Причина решения должна содержать не более 500 символов");

  if (decision.status === "ACCEPTED" && (!decision.note.trim() || !decision.actions.length || decision.actions.some((action) => !allowed.some(({ value }) => value === action))))
    throw new Error("Укажите меры и причину решения");

  const done = completion(transaction);
  const saved = { ...decision, note: decision.note.trim(), actions: decision.status === "REJECTED" ? [] : decision.actions };
  store.put({ ...complaint, status: saved.status, decision: saved });
  if (saved.actions.includes("WARN_USER")) {
    transaction.objectStore("warnings").add({
      id: `complaint-warning:${id}`, recipientId: complaint.target.subject.id,
      createdAt: saved.at, reason: saved.note, unread: true, acknowledged: false,
    } satisfies ComplaintWarning);
  }

  await done;
  publish();
}

export async function listComplaintWarnings(userId: number) {
  const db = await openDatabase();
  const rows = await requestResult(db.transaction("warnings").objectStore("warnings").index("recipient").getAll(String(userId))) as ComplaintWarning[];

  return rows.filter((item) => item.createdAt > Date.now() - WARNING_RETENTION_TIME).sort((a, b) => b.createdAt - a.createdAt);
}

export async function markComplaintWarnings(userId: number, id?: string, acknowledge = false) {
  const db = await openDatabase();
  const transaction = db.transaction("warnings", "readwrite");
  const store = transaction.objectStore("warnings");
  const rows = await requestResult(store.index("recipient").getAll(String(userId))) as ComplaintWarning[];
  const done = completion(transaction);
  rows.filter((item) => !id || item.id === id).forEach((item) => {
    store.put({ ...item, unread: false, acknowledged: item.acknowledged || acknowledge });
  });
  await done;
  publish();
}

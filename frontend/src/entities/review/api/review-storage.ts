import type { ReceivedReview, ReviewComment } from "./received-reviews";

type Book = { reviews: ReceivedReview[]; deleted: number[]; replies: Record<string, ReviewComment[]> };

type Source = "mock" | "api";

const event = "exchange:reviews";
const memory = new Map<string, Book>();

function key(source: Source, userId: number) {
  return source === "mock" ? "exchange.reviews.mock.v1" : `exchange.reviews.api.v1.${userId}`;
}

export function readReviewBook(source: Source, userId: number): Book {
  const fallback = memory.get(key(source, userId));
  if (fallback) return fallback;

  try {
    const value = JSON.parse(localStorage.getItem(key(source, userId)) ?? "null");
    if (value && Array.isArray(value.reviews) && Array.isArray(value.deleted) && value.replies)
      return value;
  } catch {
    return memory.get(key(source, userId)) ?? { reviews: [], deleted: [], replies: {} };
  }

  return memory.get(key(source, userId)) ?? { reviews: [], deleted: [], replies: {} };
}

function save(source: Source, userId: number, book: Book) {
  try {
    localStorage.setItem(key(source, userId), JSON.stringify(book));
    memory.delete(key(source, userId));
  } catch {
    memory.set(key(source, userId), book);
  }

  window.dispatchEvent(new Event(event));
}

export function rememberReview(source: Source, userId: number, review: ReceivedReview) {
  const book = readReviewBook(source, userId);
  save(source, userId, {
    ...book, deleted: book.deleted.filter((id) => id !== review.id),
    reviews: [review, ...book.reviews.filter((item) => item.id !== review.id)],
  });
}

export function forgetReview(source: Source, userId: number, id: number) {
  const book = readReviewBook(source, userId);
  save(source, userId, { ...book, reviews: book.reviews.filter((item) => item.id !== id), deleted: [...new Set([...book.deleted, id])] });
}

export function rememberComment(source: Source, userId: number, id: number, comment: ReviewComment) {
  const book = readReviewBook(source, userId);
  save(source, userId, { ...book, replies: { ...book.replies, [id]: [...(book.replies[id] ?? []), comment] } });
}

export function subscribeReviews(listener: () => void) {
  window.addEventListener(event, listener);
  window.addEventListener("storage", listener);

  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", listener);
  };
}

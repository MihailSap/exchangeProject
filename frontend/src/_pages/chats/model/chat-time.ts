const time = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });

export function chatTime(at: number): string {
  return time.format(at);
}

export function chatDay(at: number): string {
  const date = new Date(at);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === now.toDateString()) return "Сегодня";

  if (date.toDateString() === yesterday.toDateString()) return "Вчера";

  return day.format(date);
}

export function chatListTime(at: number): string {
  const date = new Date(at);

  return date.toDateString() === new Date().toDateString() ? chatTime(at) : chatDay(at);
}

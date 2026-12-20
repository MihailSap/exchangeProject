import { complaintTypes } from "./complaint";

import type { Complaint, ComplaintPerson, ComplaintReason, ComplaintTarget } from "./complaint";

const people: ComplaintPerson[] = [
  { id: "exchange-alexander", name: "Александр Петров" },
  { id: "exchange-maria", name: "Мария Смирнова" },
  { id: "exchange-dmitry", name: "Дмитрий Волков" },
  { id: "exchange-elena", name: "Елена Ким" },
];

const lots = [
  { id: "chat-laptop", title: "Ноутбук ASUS Zenbook", image: "/images/offers/laptop.png" },
  { id: "chat-camera", title: "Камера Fujifilm X-T30", image: "/images/offers/camera.png" },
  { id: "chat-tripod", title: "Штатив для камеры", image: "/images/offers/tripod.png" },
  { id: "chat-sneakers", title: "Кроссовки New Balance", image: "/images/discovery/sneakers.png" },
];

const examples: { reason: ComplaintReason; comment: string }[] = [
  { reason: "FRAUD", comment: "Пользователь просит перевести предоплату до встречи." },
  { reason: "SPAM", comment: "Неоднократно присылает одно и то же рекламное предложение." },
  { reason: "ABUSE", comment: "В переписке перешёл на личные оскорбления." },
  { reason: "FORBIDDEN_CONTENT", comment: "В объявлении есть запрещённый контент." },
  { reason: "DESCRIPTION_MISMATCH", comment: "Фактическое состояние отличается от заявленного." },
  { reason: "OTHER", comment: "Пользователь просит предоставить личные данные." },
  { reason: "FRAUD", comment: "Прислал ссылку на подозрительный сайт." },
];

export function initialComplaints(): Complaint[] {
  return complaintTypes.flatMap(({ value: type }) => examples.map((example, index) => {
    const subject = people[type === "LOT" ? [0, 1, 0, 2][index % lots.length] : index % people.length];
    const lot = lots[index % lots.length];
    const reporter = people[(people.indexOf(subject) + 1) % people.length];
    const target: ComplaintTarget = type === "LOT"
      ? { type, id: lot.id, label: lot.title, href: `/lots/${lot.id}`, subject, photos: [{ id: lot.id, name: lot.title, source: lot.image }] }
      : type === "USER"
        ? { type, id: subject.id, label: subject.name, href: `/users/${subject.id}`, subject }
        : { type, id: `example:${index}`, label: index % 2 ? "Перейдите по ссылке, там все условия." : "Сначала отправьте предоплату.", detail: lot.title, subject };

    const createdAt = Date.now() - (index + 1) * 5 * 3600_000;

    return { ...example, id: `example-${type}-${index}`, target, reporter, createdAt, status: "PENDING" as const, photos: [] };
  }));
}

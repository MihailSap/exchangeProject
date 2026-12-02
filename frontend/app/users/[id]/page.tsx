import { redirect } from "next/navigation";
import { Suspense } from "react";

import { chatProfileReference } from "../../chat-references";

import { NotFoundPage } from "@/src/_pages/not-found";
import { ProfilePage } from "@/src/_pages/profile";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;

  return { title: chatProfileReference(id)?.profile.name ?? "Профиль пользователя" };
}
export default async function PublicProfileRoute({ params }: Props) {
  const { id } = await params;
  const reference = chatProfileReference(id);
  if (reference) return (
    <Suspense fallback={<main role="status">Загружаем профиль…</main>}>
      <ProfilePage key={id} userId={reference.profile.id} chatReference={reference} />
    </Suspense>
  );

  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) redirect("/");

  return (
    <Suspense fallback={<main role="status">Загружаем профиль…</main>}>
      <ProfilePage key={id} userId={Number(id)} notFoundContent={<NotFoundPage />} />
    </Suspense>
  );
}

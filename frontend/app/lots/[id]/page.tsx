import { redirect } from "next/navigation";

import { LotPage } from "@/src/_pages/lot";
import { NotFoundPage } from "@/src/_pages/not-found";

export const metadata = { title: "Информация о лоте" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) redirect("/");

  return <LotPage id={Number(id)} notFoundContent={<NotFoundPage />} />;
}

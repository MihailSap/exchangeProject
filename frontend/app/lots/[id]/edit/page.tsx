import { redirect } from "next/navigation";

import { LotEditorPage } from "@/src/_pages/lot";

export const metadata = { title: "Редактирование лота" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) redirect("/");

  return <LotEditorPage id={Number(id)} />;
}

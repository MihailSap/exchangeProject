import { Suspense } from "react";

import type { Metadata } from "next";

import { ChatsPage } from "@/src/_pages/chats";
import { Loading } from "@/src/shared/ui/loading";

export const metadata: Metadata = {
  title: "Чаты",
  robots: { index: false, follow: false },
};

export default function Page() {
  const fallback = <Loading label="Загружаем чаты…" />;

  return (
    <Suspense fallback={fallback}>
      <ChatsPage />
    </Suspense>
  );
}

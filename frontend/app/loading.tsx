"use client";

import { usePathname } from "next/navigation";

import { Loading } from "@/src/shared/ui/loading";
import { SiteFooter, SiteHeader } from "@/src/widgets/site-chrome";

export default function RouteLoading() {
  const pathname = usePathname();

  if (pathname !== "/catalog" && pathname !== "/offers")
    return <Loading label="Загружаем страницу…" />;

  return (
    <div className="sitePage">
      <SiteHeader />
      <main>
        <Loading label={pathname === "/catalog" ? "Загружаем каталог…" : "Загружаем предложения…"} />
      </main>
      <SiteFooter />
    </div>
  );
}

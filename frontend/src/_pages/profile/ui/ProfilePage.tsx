"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { CompletedPanel } from "./CompletedPanel";
import { LotCard } from "./LotCard";
import styles from "./ProfilePage.module.scss";
import { ReviewsPanel } from "./ReviewsPanel";
import { DEMO_EXCHANGES, DEMO_REVIEWS, DEMO_SENT_REVIEWS } from "../model/demo-data";
import { useProfileLots } from "../model/use-profile-lots";

import type { LotAction } from "./LotCard";
import type { ProfileLotFilter } from "../model/use-profile-lots";
import type { Lot } from "@/src/entities/lot";
import type { UserProfile } from "@/src/entities/profile";
import type { IconName } from "@/src/shared/ui/icon";
import type { ReactNode } from "react";

import { getLotPath, republishLot } from "@/src/entities/lot";
import { serverOffers } from "@/src/entities/offer";
import { getPublicProfile, resendConfirmation } from "@/src/entities/profile";
import { updateSessionProfile, useSession } from "@/src/entities/session";
import { HelpDialog } from "@/src/features/help";
import { DeleteLotDialog as LotDialog } from "@/src/features/lot-management";
import { useNotifications } from "@/src/features/notifications";
import { useOfferCounts } from "@/src/features/offer-flow";
import { ProfileSettings } from "@/src/features/profile-settings";
import { ReportButton } from "@/src/features/report";
import { ApiError } from "@/src/shared/api/client";
import { Avatar } from "@/src/shared/ui/avatar";
import { Breadcrumbs } from "@/src/shared/ui/breadcrumbs";
import { Icon } from "@/src/shared/ui/icon";
import { Loading } from "@/src/shared/ui/loading";
import { useToast } from "@/src/shared/ui/toast/ToastProvider";
import { OfferFeed } from "@/src/widgets/offer-list";
import { SiteFooter, SiteHeader } from "@/src/widgets/site-chrome";

type LoadState =
  { status: "loading" } | { status: "error" } | { status: "missing" } | { status: "ready"; profile: UserProfile };

type Section = "lots" | "reviews" | "settings";

const completedOfferStatuses = ["COMPLETED"] as const;

const FILTERS: { value: ProfileLotFilter; label: string }[] = [
  { value: "all", label: "Все лоты" },
  { value: "ACTIVE", label: "Активные" },
  { value: "MODERATION", label: "На модерации" },
  { value: "ARCHIVED", label: "Архив" },
  { value: "COMPLETED", label: "Завершённые" },
];

export function ProfilePage({ userId, notFoundContent, chatReference }: {
  userId?: number;
  notFoundContent?: ReactNode;
  chatReference?: { profile: UserProfile; lots: { lot: Lot; path: string }[] };
}) {
  const own = userId === undefined;
  const { user, ready, setUser } = useSession();
  const viewerId = user?.id;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { notify } = useToast();
  const { receive } = useNotifications();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [help, setHelp] = useState(false);
  const [dialog, setDialog] = useState<{ action: LotAction; lot: Lot } | null>(null);
  const [sending, setSending] = useState(false);
  const [resendAt, setResendAt] = useState<number>(0);
  const [now, setNow] = useState(0);
  const requestedSection = search.get("section");
  const section: Section =
    requestedSection === "reviews" && !chatReference
      ? "reviews"
      : own && requestedSection === "settings"
        ? "settings"
        : "lots";

  const filters = own ? FILTERS : FILTERS.filter(({ value }) => value === "all" || (!chatReference && !serverOffers && value === "COMPLETED"));
  const requestedFilter = search.get("status");
  const filter = filters.find(({ value }) => value === requestedFilter)?.value ?? "all";

  useEffect(() => {
    if (!ready || chatReference) return;

    if (own && !viewerId) {
      router.replace("/login");

      return;
    }

    if (!own && viewerId === userId) {
      router.replace("/profile");

      return;
    }

    let active = true;
    setState({ status: "loading" });
    const request = own
      ? updateSessionProfile().then((profile): UserProfile => ({
        ...profile,
        emailConfirmed: profile.emailConfirmed ?? false,
      }))
      : getPublicProfile(userId);

    request
      .then((profile) => {
        if (!active) return;

        setState({ status: "ready", profile });
      })
      .catch((error: unknown) => {
        if (!active) return;

        if (notFoundContent && error instanceof ApiError && error.status === 404) {
          setState({ status: "missing" });

          return;
        }

        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          router.replace(error.status === 401 && own ? "/login" : "/");
        } else setState({ status: "error" });

        notify({
          kind: "error",
          title: error instanceof Error ? error.message : "Не удалось загрузить профиль",
        });
      });

    return () => {
      active = false;
    };
  }, [ready, viewerId, userId, own, router, notify, attempt, notFoundContent, chatReference]);

  useEffect(() => {
    if (!resendAt) return;

    const timer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(timer);
  }, [resendAt]);

  function navigate(nextSection: Section, nextFilter: ProfileLotFilter = filter) {
    const query = new URLSearchParams();
    if (nextSection !== "lots") query.set("section", nextSection);

    if (nextFilter !== "all" && nextSection === "lots") query.set("status", nextFilter);

    router.replace(`${pathname}${query.size ? `?${query}` : ""}`, { scroll: false });
  }

  async function resend() {
    if (sending || resendAt > Date.now()) return;

    setSending(true);
    try {
      await resendConfirmation();
      setResendAt(Date.now() + 300_000);
      setNow(Date.now());
      notify({
        kind: "success",
        title: "Письмо отправлено",
        description: "Проверьте почту и папку «Спам».",
      });
    } catch (error) {
      notify({
        kind: "error",
        title: error instanceof Error ? error.message : "Не удалось отправить письмо",
      });
    } finally {
      setSending(false);
    }
  }

  const profile =
    chatReference?.profile ?? (state.status === "ready"
      ? own && user
        ? { ...user, emailConfirmed: user.emailConfirmed ?? false }
        : state.profile.id === userId ? state.profile : null
      : null);

  useEffect(() => {
    if (profile) document.title = own ? "Меняемся - Личный кабинет" : `Меняемся - ${profile.name}`;
  }, [own, profile?.name]);
  const reportProfileId = chatReference ? pathname.split("/").at(-1) : profile ? String(profile.id) : undefined;
  const canManage = own && user?.status === "ACTIVE" && profile?.emailConfirmed === true;
  const lotOwnerId = !chatReference && profile && section === "lots" && (own ? profile.id === viewerId : viewerId !== userId)
    ? profile.id
    : undefined;

  const lotList = useProfileLots(lotOwnerId, own, section === "lots" ? filter : null);
  const visibleLots = chatReference?.lots ?? lotList.lots.map((lot) => ({ lot, path: getLotPath(lot) }));
  const lotsLoading = !chatReference && lotList.loading;
  const accessError = lotList.error?.status;

  useEffect(() => {
    if (accessError === 401 && own) router.replace("/login");

    if (accessError === 403) router.replace("/");
  }, [accessError, own, router]);

  const reviews = DEMO_REVIEWS;
  const sentReviews = DEMO_SENT_REVIEWS.map((review) => ({
    ...review,
    authorId: profile?.id ?? 1,
    authorName: profile?.name ?? review.authorName,
  }));

  const exchanges = DEMO_EXCHANGES;
  const completedCount = useOfferCounts(own ? viewerId : undefined, true)?.completed;
  const count = (status: ProfileLotFilter) =>
    status === "COMPLETED" ? (own ? completedCount ?? "—" : exchanges.length) : chatReference?.lots.length ?? lotList.counts[status] ?? "—";

  async function onAction(action: LotAction, lot: Lot) {
    if (action === "view") {
      router.push(getLotPath(lot));

      return;
    }

    if (!own || !canManage) return;

    if ((action === "republish" || action === "edit") && !canManage) return;

    if (action === "edit") {
      router.push(`${getLotPath(lot)}/edit`);

      return;
    }

    if (action === "republish") {
      try {
        const updated = await republishLot(lot);
        lotList.reload();
        if (action === "republish")
          receive({
            id: `republished:${lot.id}:${updated.published_at}`,
            type: "LOT_REPUBLISHED",
            lotId: lot.id,
            lotPath: getLotPath(lot),
            lotTitle: lot.title,
            createdAt: new Date().toISOString(),
          });

        notify({
          kind: "success",
          title: "Лот опубликован заново",
        });
      } catch (error) {
        notify({
          kind: "error",
          title: error instanceof Error ? error.message : "Не удалось изменить лот",
        });
      }
    } else setDialog({ action, lot });
  }

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  if (state.status === "missing") return notFoundContent;

  return (
    <div className="sitePage">
      <SiteHeader />
      <main className={styles.main}>
        <div className={styles.pageHeading}>
          <Breadcrumbs
            items={[
              { label: "Главная", href: "/" },
              { label: own ? "Личный кабинет" : "Профиль пользователя" },
            ]}
          />
          <h1>{own ? "Личный кабинет" : "Профиль пользователя"}</h1>
        </div>
        {!profile || !ready || (own && !user) ? (
          <section className={styles.loading} aria-live="polite">
            {state.status === "error" ? (
              <>
                <h2>Не удалось загрузить профиль</h2>
                <p>Попробуйте ещё раз немного позже.</p>
                <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                  Повторить
                </button>
              </>
            ) : (
              <Loading label="Загружаем профиль…" />
            )}
          </section>
        ) : (
          <div className={styles.layout}>
            <aside className={styles.sidebar} aria-label="Профиль и разделы кабинета">
              <div className={styles.identity}>
                <Avatar name={profile.name} src={profile.avatarUrl} />
                <div>
                  <h2>{profile.name}</h2>
                  <p>
                    {profile.region || "Регион не указан"}
                    {profile.createdAt
                      ? ` · участник с ${new Date(profile.createdAt).getFullYear()}`
                      : ""}
                  </p>
                </div>
              </div>
              <span
                className={`${styles.verified} ${!profile.emailConfirmed ? styles.unverified : ""}`}
              >
                {profile.emailConfirmed ? "Почта подтверждена" : "Почта не подтверждена"}
              </span>
              {own && !profile.emailConfirmed && (
                <button
                  type="button"
                  className={styles.resend}
                  disabled={sending || wait > 0}
                  onClick={resend}
                >
                  {sending
                    ? "Отправляем…"
                    : wait > 0
                      ? `Повторить через ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, "0")}`
                      : "Отправить письмо повторно"}
                </button>
              )}
              {!own && profile.contacts && (
                <div className={styles.publicInfo}>
                  <p>{profile.contacts}</p>
                </div>
              )}
              <nav className={styles.sideNav} aria-label="Разделы профиля">
                {(
                  [
                    { id: "lots", label: own ? "Мои лоты" : "Лоты пользователя", icon: "lots" },
                    ...(chatReference ? [] : [{ id: "reviews", label: "Отзывы и рейтинг", icon: "star" }]),
                    ...(own
                      ? [{ id: "settings", label: "Настройки профиля", icon: "settings" }]
                      : []),
                  ] as { id: Section; label: string; icon: IconName }[]
                ).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-current={section === item.id ? "page" : undefined}
                    className={section === item.id ? styles.selected : ""}
                    onClick={() => navigate(item.id)}
                  >
                    <Icon name={item.icon} />
                    {item.label}
                  </button>
                ))}
              </nav>
              <div className={styles.help}>
                <h3>Нужна помощь?</h3>
                <p>Ответы на вопросы о публикации и обмене.</p>
                <button type="button" onClick={() => setHelp(true)}>
                  Открыть справку
                </button>
              </div>
              {!own && (
                <div className={styles.reportLink}>
                  <ReportButton
                    variant="link"
                    target={{
                      type: "USER", id: reportProfileId ?? String(profile.id), label: profile.name, href: pathname,
                      subject: { id: reportProfileId ?? String(profile.id), name: profile.name },
                      photos: profile.avatarUrl ? [{ id: "avatar", name: profile.name, source: profile.avatarUrl }] : [],
                    }}
                  />
                </div>
              )}
            </aside>
            <div className={styles.content}>
              {own && user?.status === "FROZEN" && (
                <p className={styles.restriction} role="status">
                  Аккаунт заморожен. Управление лотами недоступно.
                </p>
              )}
              {section === "settings" && own && user ? (
                <ProfileSettings key={user.id} user={user} onSaved={setUser} />
              ) : section === "reviews" ? (
                <ReviewsPanel key={`${viewerId}:${profile.id}`} profile={profile} viewerId={viewerId} reviews={reviews} sentReviews={sentReviews} />
              ) : (
                <>
                  <div className={styles.contentHeading}>
                    <h2>{own ? "Мои лоты" : "Лоты пользователя"}</h2>
                    {own &&
                      (canManage ? (
                        <Link className={styles.newLot} href="/lots/new">
                          + Новый лот
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className={styles.newLot}
                          disabled
                          title={
                            user?.status === "FROZEN"
                              ? "Действие недоступно — аккаунт заморожен"
                              : "Подтвердите почту для публикации"
                          }
                        >
                          + Новый лот
                        </button>
                      ))}
                  </div>
                  <div className={`${styles.stats} ${!own ? styles.publicStats : ""}`}>
                    {(
                      [
                        {
                          label: own ? "Активные" : "Все лоты",
                          status: own ? "ACTIVE" : "all",
                          icon: "active",
                          value: count(own ? "ACTIVE" : "all"),
                        },
                        ...(own
                          ? [
                            {
                              label: "На модерации",
                              status: "MODERATION",
                              icon: "moderation",
                              value: count("MODERATION"),
                            },
                            {
                              label: "Архив",
                              status: "ARCHIVED",
                              icon: "archive",
                              value: count("ARCHIVED"),
                            },
                          ]
                          : []),
                        ...(!chatReference && (own || !serverOffers) ? [{
                          label: "Завершённые обмены",
                          status: "COMPLETED",
                          icon: "completed",
                          value: count("COMPLETED"),
                        }] : []),
                      ] as { label: string; status: ProfileLotFilter; icon: string; value: number | string }[]
                    ).map((item) => (
                      <button
                        type="button"
                        key={item.status}
                        onClick={() => navigate("lots", item.status)}
                        className={styles.stat}
                      >
                        <span>{item.label}</span>
                        <strong>{item.value}</strong>
                        <Image
                          src={`/images/profile/dot-${item.icon}.svg`}
                          alt=""
                          width={24}
                          height={24}
                        />
                      </button>
                    ))}
                  </div>
                  <nav className={styles.filters} aria-label="Фильтры лотов">
                    {filters.map((item) => (
                      <button
                        type="button"
                        key={item.value}
                        className={filter === item.value ? styles.activeFilter : ""}
                        aria-pressed={filter === item.value}
                        onClick={() => navigate("lots", item.value)}
                      >
                        {item.label}
                        <span>
                          {count(item.value)}
                        </span>
                      </button>
                    ))}
                  </nav>
                  {filter === "COMPLETED" ? (
                    <div className={styles.completed}>
                      {own ? <OfferFeed key={profile.id} viewerId={profile.id} statuses={completedOfferStatuses} empty="Завершённых обменов пока нет." />
                        : <CompletedPanel exchanges={exchanges} />}
                    </div>
                  ) : visibleLots.length ? (
                    <>
                      <div className={styles.lots} aria-busy={lotsLoading}>
                        {visibleLots.map(({ lot, path }, index) => (
                          <LotCard
                            key={lot.id}
                            eager={index === 0}
                            lot={lot}
                            path={path}
                            own={own}
                            canManage={canManage}
                            onAction={onAction}
                          />
                        ))}
                      </div>
                      {!lotList.error && lotList.hasMore && (
                        <div className={styles.empty}>
                          {lotsLoading ? <Loading compact label="Загружаем лоты…" /> : (
                            <button type="button" onClick={lotList.loadMore}>Загрузить ещё</button>
                          )}
                        </div>
                      )}
                    </>
                  ) : lotsLoading ? (
                    <div className={styles.loading} aria-live="polite">
                      <Loading label="Загружаем лоты…" />
                    </div>
                  ) : !lotList.error ? (
                    <div className={own ? `${styles.empty} ${styles.emptyStatus}` : styles.empty}>
                      <h3>{filter === "all" ? own ? "У вас пока нет лотов" : "У пользователя пока нет лотов" : "Нет лотов с выбранным статусом"}</h3>
                      {filter === "all" && own && canManage ? (
                        <Link className={styles.newLot} href="/lots/new">Разместить лот</Link>
                      ) : null}
                    </div>
                  ) : null}
                  {filter !== "COMPLETED" && lotList.error && (
                    <div className={styles.empty} role="status">
                      <p>{lotList.error.message}</p>
                      <button type="button" onClick={lotList.reload}>Повторить</button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
      {help && <HelpDialog onClose={() => setHelp(false)} />}
      {dialog && (
        <LotDialog
          key={`${dialog.lot.id}:${dialog.action}`}
          {...dialog}
          onClose={() => setDialog(null)}
          onDelete={() => {
            lotList.reload();
            setDialog(null);
            notify({ kind: "success", title: "Лот удалён" });
          }}
        />
      )}
    </div>
  );
}

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const session = {
  accessToken: "access",
  refreshToken: "refresh",
  user: { id: 1, email: "user@example.com", name: "Имя", status: "ACTIVE" },
};

function environment(fetch = async () => new Response(null, { status: 204 })) {
  const storage = new Map();
  const cache = new Map();
  const events = [];
  const window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    dispatchEvent: (event) => events.push(event.type),
  };

  function load(name, parent = root) {
    const base = name.startsWith("@/")
      ? path.join(root, name.slice(2))
      : path.resolve(parent, name);

    const filename = [base, `${base}.ts`, path.join(base, "index.ts")].find(
      (candidate) => existsSync(candidate) && candidate.endsWith(".ts"),
    );

    if (!filename) throw new Error(`Cannot load ${name}`);

    if (cache.has(filename)) return cache.get(filename).exports;

    const module = { exports: {} };
    cache.set(filename, module);
    const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;

    vm.runInNewContext(
      compiled,
      {
        module,
        exports: module.exports,
        require: (request) => load(request, path.dirname(filename)),
        window,
        fetch,
        Headers,
        Response,
        DOMException,
        Event,
        atob,
        FormData,
        Blob,
        URL,
        URLSearchParams,
        process: { env: {} },
      },
      { filename },
    );

    return module.exports;
  }

  return { load, storage, events };
}

test("forms validate required fields, password match and maximum lengths", () => {
  const { validate, INITIAL_VALUES } = environment().load(
    "@/src/features/auth/model/auth-validation",
  );

  assert.equal(Object.keys(validate(INITIAL_VALUES, "register")).length, 4);
  const valid = {
    name: "Имя",
    email: "user@example.com",
    password: "password123",
    repeatPassword: "password123",
  };

  assert.equal(Object.keys(validate(valid, "register")).length, 0);
  assert.ok(validate({ ...valid, repeatPassword: "different" }, "reset").repeatPassword);
  assert.ok(validate({ ...valid, name: "a".repeat(81) }, "register").name);
  assert.ok(validate({ ...valid, password: "a".repeat(129) }, "login").password);
  assert.ok(validate({ ...valid, email: `${"a".repeat(250)}@test.com` }, "forgot").email);
});

test("stored session rejects malformed user data and notifies on changes", () => {
  const env = environment();
  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  assert.equal(model.readSession().user.id, 1);
  env.storage.set("exchange.auth.session", JSON.stringify({ ...session, user: { name: 42 } }));
  assert.equal(model.readSession(), null);
  env.storage.set("exchange.auth.session", "{broken");
  assert.equal(model.readSession(), null);
  model.clearSession();
  assert.equal(env.events.length, 2);
});

for (const payload of [
  { error: { message: "Ошибка сервера" } },
  { error: { details: [{ message: "Ошибка поля" }] } },
  { error: { message: 42, details: [null] } },
]) {
  test(`API handles error payload ${JSON.stringify(payload)}`, async () => {
    const { apiRequest } = environment(async () => Response.json(payload, { status: 400 })).load(
      "@/src/shared/api/client",
    );

    const expected =
      payload.error.message === "Ошибка сервера"
        ? "Ошибка сервера"
        : (payload.error.details?.[0]?.message ?? "Fallback");

    await assert.rejects(
      apiRequest("/example", { fallbackMessage: "Fallback" }),
      (error) => error.message === expected && error.status === 400,
    );
  });
}

test("duplicate category slug explains the conflict and preserves server messages", async () => {
  for (const message of [null, "Адрес уже занят"]) {
    const { apiRequest } = environment(async () => Response.json({
      error: { code: "SLUG_EXISTS_EXCEPTION", message },
    }, { status: 409 })).load("@/src/shared/api/client");

    await assert.rejects(apiRequest("/categories", { method: "POST" }), (error) =>
      error.status === 409 &&
      error.code === "SLUG_EXISTS_EXCEPTION" &&
      error.message === (message ?? "Категория с таким адресом (slug) уже существует. Укажите другой адрес."),
    );
  }
});

test("category deletion explains linked lots and wants and preserves server messages", async () => {
  for (const message of [null, "Категория используется"]) {
    const api = environment(async () => Response.json({
      error: { code: "CATEGORY_HAS_DEPENDENCIES", message },
    }, { status: 409 })).load("@/src/features/administration/api/admin-api");

    await assert.rejects(api.deleteAdminCategory(3), (error) =>
      error.status === 409 &&
      error.code === "CATEGORY_HAS_DEPENDENCIES" &&
      error.message === (message ?? "Нельзя удалить категорию, с которой связаны лоты или пожелания к обмену. Вы можете скрыть её."),
    );
  }
});

test("category fields respect the database limit of 100 characters", () => {
  const { categoryErrors } = environment().load("@/src/features/administration/model/contracts");
  assert.equal(categoryErrors("а".repeat(100), "a".repeat(100), "true").name, undefined);
  assert.equal(categoryErrors("а".repeat(100), "a".repeat(100), "true").slug, undefined);
  assert.ok(categoryErrors("а".repeat(101), "valid", "true").name);
  assert.ok(categoryErrors("Категория", "a".repeat(101), "true").slug);
});

test("API converts network errors into UI fallback and accepts 204", async () => {
  const failed = environment(async () => {
    throw new TypeError("Failed to fetch");
  }).load("@/src/shared/api/client");

  await assert.rejects(
    failed.apiRequest("/example", { fallbackMessage: "Повторите позже" }),
    (error) => error.message === "Повторите позже" && error.status === 0,
  );
  const empty = environment().load("@/src/shared/api/client");
  assert.equal(await empty.apiRequest("/example"), undefined);
});

test("late token renewal cannot restore a signed out session", async () => {
  let release;
  const env = environment(async (url) => {
    if (url.endsWith("/auth/token"))
      return new Promise((resolve) => {
        release = () => resolve(Response.json({ data: { accessToken: "new-access" } }));
      });

    return new Response(null, { status: 401 });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const { apiRequest } = env.load("@/src/shared/api/client");
  const request = apiRequest("/example", { authenticated: true });
  while (!release) await new Promise((resolve) => setImmediate(resolve));

  model.clearSession();
  release();
  await assert.rejects(request, (error) => error.status === 401);
  assert.equal(model.readSession(), null);
});

test("profile requests share one in-flight response and validate DTO", async () => {
  let requests = 0;
  const env = environment(async () => {
    requests += 1;

    return Response.json({
      data: { ...session.user, email_confirmed: true, role: "USER", avatar_url: null, review_statistics: { rating: 4.5, reviews_count: 2 } },
    });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const { updateSessionProfile } = env.load("@/src/entities/session/api/profile");
  const first = updateSessionProfile();
  assert.equal(first, updateSessionProfile());
  const user = await first;
  assert.equal(requests, 1);
  assert.equal(user.emailConfirmed, true);
  assert.deepEqual({ ...model.readSession().user.review_statistics }, { rating: 4.5, reviews_count: 2 });
});

test("invalid profile response is rejected without overwriting the session", async () => {
  const env = environment(async () =>
    Response.json({ data: { id: "invalid", email_confirmed: true } }),
  );

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const { updateSessionProfile } = env.load("@/src/entities/session/api/profile");
  await assert.rejects(updateSessionProfile(), (error) => error.status === 502);
  assert.equal(model.readSession().user.name, session.user.name);
});

test("401 after token rotation clears the rotated session", async () => {
  const env = environment(async (url) => {
    if (url.endsWith("/auth/token")) return Response.json({ data: { accessToken: "new-access" } });

    if (url.endsWith("/auth/refresh"))
      return Response.json({
        data: { accessToken: "rotated-access", refreshToken: "rotated-refresh" },
      });

    return new Response(null, { status: 401 });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const { apiRequest } = env.load("@/src/shared/api/client");
  await assert.rejects(
    apiRequest("/example", { authenticated: true }),
    (error) => error.status === 401,
  );
  assert.equal(model.readSession(), null);
});

test("profile 401 renews tokens and retries once with the new access", async () => {
  const calls = [];
  const env = environment(async (url, options) => {
    calls.push(url.split("/api/v1")[1]);
    if (url.endsWith("/auth/token")) return Response.json({ data: { accessToken: "new-access" } });

    if (url.endsWith("/auth/refresh"))
      return Response.json({ data: { accessToken: "rotated-access", refreshToken: "rotated" } });

    if (options.headers.get("Authorization") === "Bearer access")
      return new Response(null, { status: 401 });

    assert.equal(options.headers.get("Authorization"), "Bearer rotated-access");

    return Response.json({ data: { ...session.user, email_confirmed: true, role: "USER", review_statistics: { rating: null, reviews_count: 0 } } });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const user = await env.load("@/src/entities/session/api/profile").updateSessionProfile();
  assert.equal(user.id, 1);
  assert.deepEqual(calls, ["/users/me", "/auth/token", "/auth/refresh", "/users/me"]);
});

test("parallel 401 responses share token renewal", async () => {
  let renewals = 0;
  let rotations = 0;
  let retries = 0;
  const env = environment(async (url, options) => {
    if (url.endsWith("/auth/token")) {
      renewals += 1;

      return Response.json({ data: { accessToken: "new-access" } });
    }

    if (url.endsWith("/auth/refresh")) {
      rotations += 1;

      return Response.json({ data: { accessToken: "rotated-access", refreshToken: "rotated" } });
    }

    if (options.headers.get("Authorization") === "Bearer access")
      return new Response(null, { status: 401 });

    retries += 1;

    return Response.json({ data: true });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const { apiRequest } = env.load("@/src/shared/api/client");
  await Promise.all([
    apiRequest("/first", { authenticated: true }),
    apiRequest("/second", { authenticated: true }),
  ]);
  assert.equal(renewals, 1);
  assert.equal(rotations, 1);
  assert.equal(retries, 2);
});

for (const status of [403, 404]) {
  test(`HTTP ${status} never triggers refresh or clears the session`, async () => {
    let calls = 0;
    const env = environment(async () => {
      calls += 1;

      return Response.json({ error: { message: "Server error" } }, { status });
    });

    const model = env.load("@/src/entities/session/model/session");
    model.writeSession(session);
    const { apiRequest } = env.load("@/src/shared/api/client");
    await assert.rejects(
      apiRequest("/example", { authenticated: true }),
      (error) => error.status === status,
    );
    assert.equal(calls, 1);
    assert.ok(model.readSession());
  });
}

test("late 401 reuses the completed rotation without losing the session", async () => {
  let release;
  let renewals = 0;
  const env = environment(async (url, options) => {
    if (url.endsWith("/auth/token")) {
      renewals += 1;

      return Response.json({ data: { accessToken: "new-access" } });
    }

    if (url.endsWith("/auth/refresh"))
      return Response.json({ data: { accessToken: "rotated-access", refreshToken: "rotated" } });

    if (options.headers.get("Authorization") === "Bearer access") {
      if (url.endsWith("/slow"))
        return new Promise((resolve) => {
          release = () => resolve(new Response(null, { status: 401 }));
        });

      return new Response(null, { status: 401 });
    }

    assert.equal(options.headers.get("Authorization"), "Bearer rotated-access");

    return Response.json({ data: true });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const { apiRequest } = env.load("@/src/shared/api/client");
  const slow = apiRequest("/slow", { authenticated: true });
  await apiRequest("/fast", { authenticated: true });
  release();
  await slow;
  assert.equal(renewals, 1);
  assert.equal(model.readSession().refreshToken, "rotated");
});

test("profile settings allow empty contacts and still validate field limits and region", () => {
  const { validateProfile, validateAvatar } = environment().load(
    "@/src/features/profile-settings/model/validation",
  );

  const initial = { name: "User", region: "Москва", contacts: "Telegram" };
  assert.equal(Object.keys(validateProfile(initial, ["Москва"])).length, 0);
  assert.equal(Object.keys(validateProfile({ ...initial, contacts: "" }, ["Москва"])).length, 0);
  assert.equal(Object.keys(validateProfile({ ...initial, contacts: "  " }, ["Москва"])).length, 0);
  const errors = validateProfile({ name: "x", region: "unknown", contacts: "" }, ["Москва"]);
  assert.ok(errors.name && errors.region);
  assert.equal(errors.contacts, undefined);
  assert.ok(validateProfile({ ...initial, contacts: "x".repeat(501) }, ["Москва"]).contacts);
  assert.ok(validateAvatar({ type: "image/svg+xml", size: 100 }));
  assert.ok(validateAvatar({ type: "image/png", size: 11 * 1024 * 1024 }));
  assert.equal(validateAvatar({ type: "image/jpeg", size: 1024 }), undefined);
});

test("demo lots match transport fields, ratings average all reviews and reviews are newest first", () => {
  const env = environment();
  const { createDemoLots } = env.load("@/src/entities/lot/model/fixtures");
  const { DEMO_REVIEWS, DEMO_EXCHANGES, ratingOf, latestReviews } = env.load(
    "@/src/_pages/profile/model/demo-data",
  );

  const lots = createDemoLots(1, "User", "Москва");
  assert.equal(lots.filter((lot) => lot.status === "ACTIVE").length, 4);
  assert.equal(lots.filter((lot) => lot.status === "MODERATION").length, 2);
  assert.equal(lots.filter((lot) => lot.status === "ARCHIVED").length, 2);
  assert.equal(ratingOf([]), null);
  assert.equal(ratingOf(DEMO_REVIEWS), 14 / 3);
  const shuffled = [...DEMO_REVIEWS].reverse();
  assert.equal(latestReviews(shuffled)[0].id, 1);
  assert.equal(shuffled[0].id, 3);
  assert.ok(
    DEMO_EXCHANGES.every((exchange) =>
      lots.some((lot) => lot.id === exchange.lotId && lot.status === "COMPLETED"),
    ),
  );
  assert.equal(lots[0].wants[0].want_type, "KEYWORDS");
  assert.ok(lots[0].category.name);
});

test("multipart profile update preserves boundary headers and synchronizes the saved avatar", async () => {
  const data = new FormData();
  data.append("region", "Москва");
  let sent = false;
  const env = environment(async (url, options) => {
    assert.ok(url.endsWith("/users/me"));
    assert.equal(options.method, "PATCH");
    assert.equal(options.body, data);
    assert.equal(options.headers.has("Content-Type"), false);
    assert.equal(options.headers.get("Authorization"), "Bearer access");
    sent = true;

    return Response.json({
      data: {
        ...session.user,
        region: "Москва",
        avatar_url: "new-avatar.png",
        review_statistics: { rating: null, reviews_count: 0 },
        role: "USER",
        email_confirmed: true,
      },
    });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const saved = await env.load("@/src/entities/session/api/profile").saveSessionProfile(data);
  assert.equal(sent, true);
  assert.equal(saved.avatarUrl, "new-avatar.png");
  assert.equal(model.readSession().user.avatarUrl, "new-avatar.png");
});

test("public profile response is validated and does not expose an email", async () => {
  const env = environment(async () =>
    Response.json({
      data: {
        id: 2,
        name: "Public User",
        email: "private@example.com",
        review_statistics: { rating: 4.5, reviews_count: 2 },
        email_confirmed: false,
        region: "Москва",
        created_at: "2025-01-01T00:00:00Z",
      },
    }),
  );

  const profile = await env.load("@/src/entities/profile/api/profile-api").getPublicProfile(2);
  assert.equal(profile.id, 2);
  assert.equal("email" in profile, false);
  assert.deepEqual({ ...profile.review_statistics }, { rating: 4.5, reviews_count: 2 });
  await assert.rejects(
    env.load("@/src/entities/profile/api/profile-api").getPublicProfile(3),
    (error) => error.status === 502,
  );
});

test("notification events group messages, expire after seven days and keep newest first", () => {
  const model = environment().load("@/src/features/notifications/model/notifications");
  const now = Date.now();
  const event = {
    id: "one",
    type: "CHAT_MESSAGE",
    chatId: 3,
    createdAt: new Date(now - 1000).toISOString(),
  };

  assert.equal(model.isNotificationEvent(event), true);
  assert.equal(model.isNotificationEvent({ ...event, chatId: "3" }), false);
  assert.equal(model.isNotificationEvent({ ...event, createdAt: "invalid" }), false);
  let items = model.mergeNotification([], event);
  items = model.mergeNotification(items, {
    ...event,
    id: "two",
    createdAt: new Date(now).toISOString(),
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].count, 2);
  assert.equal(model.notificationText(items[0]).text, "Пришло несколько новых сообщений");
  assert.equal(model.mergeNotification(items, { ...event, id: "two" }).length, 1);
  assert.equal(model.notificationHref(items[0]), "/chats/3");
  assert.equal(model.notificationHref({ ...event, type: "NEW_OFFER", offerId: 8 }), "/offers/8");
  assert.equal(
    model.retainNotifications(
      [{ ...items[0], createdAt: new Date(now - 8 * 86400_000).toISOString() }],
      now,
    ).length,
    0,
  );
  assert.equal(model.isImportant("LOT_APPROVED"), false);
  assert.equal(model.categoryOf("MODERATOR_WARNING"), null);
});

test("lot form rejects invalid fields, photos and serializes Spring multipart names", () => {
  const form = environment().load("@/src/_pages/lot/model/form");
  const values = {
    ...form.initialValues(null, "Москва"),
    title: "Камера",
    description: "Камера в хорошем состоянии",
    categoryId: "1",
    cost: "12000,50",
    wantTypes: ["KEYWORDS"],
    keywords: ["Книги"],
  };

  assert.equal(Object.keys(form.validateLotForm(values, ["Москва"], [1], 1)).length, 0);
  assert.ok(
    form.validateLotForm(
      { ...values, title: "x", cost: "-1", region: "Unknown", keywords: [] },
      ["Москва"],
      [1],
      0,
    ).photos,
  );
  assert.equal(form.isFormValues({ ...values, type: "INVALID" }), false);
  assert.ok(form.validatePhotos([{ type: "image/svg+xml", size: 1 }]));
  assert.ok(form.validatePhotos([{ type: "image/png", size: 11 * 1024 * 1024 }]));
  const body = form.toMultipart(values, []);
  assert.equal(body.get("category_id"), "1");
  assert.equal(body.get("estimated_cost"), "12000.50");
  assert.equal(body.get("wants[0].wantType"), "KEYWORDS");
  assert.equal(body.get("wants[0].keywords"), "Книги");
  assert.equal(body.has("categoryId"), false);
});

test("lot API validates nullable dates, caches per session and sends text updates without appending wants", async () => {
  let calls = 0;
  const env = environment(async (_url, options) => {
    calls++;
    if (options.method === "PATCH") {
      const body = options.body;
      assert.ok(body instanceof FormData);
      assert.equal(body.get("title"), "Обновлённая камера");
      assert.equal(body.get("categoryId"), "1");
      assert.equal(body.get("estimatedCost"), "1000");
      assert.equal(body.has("photos"), false);
      assert.equal([...body.keys()].some((key) => key.startsWith("wants")), false);
    }

    return Response.json({ data: lot });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession(session);
  const lot = {
    ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0],
    id: 42,
    published_at: null,
    expires_at: null,
  };

  const api = env.load("@/src/entities/lot/api/lot-api");
  await api.getLot(42);
  await api.getLot(42);
  assert.equal(calls, 1);
  model.writeSession({ ...session, refreshToken: "another" });
  await api.getLot(42);
  assert.equal(calls, 2);
  await api.updateLot(
    lot,
    {
      title: "Обновлённая камера",
      description: lot.description,
      category_id: 1,
      region: lot.region,
      type: lot.type,
      delivery_method: lot.delivery_method,
      estimated_cost: 1000,
    },
    lot.wants,
  );
  assert.equal(calls, 3);
  await api.getLot(42);
  assert.equal(calls, 4);
  assert.equal(
    env.load("@/src/entities/lot/model/validation").isLot({ ...lot, owner: null }),
    false,
  );
});

test("numeric lot reads and mutations never use old local fixtures instead of the server", async () => {
  const calls = [];
  const env = environment(async (url, options) => {
    calls.push(options.method ?? "GET");
    if (options.method === "DELETE") return new Response(null, { status: 204 });

    return Response.json({ data: { ...lot, title: "Серверный лот" } });
  });

  const fixtures = env.load("@/src/entities/lot/model/fixtures");
  const [lot] = fixtures.initializeFixtureLots(1, "First", "Москва");
  const api = env.load("@/src/entities/lot/api/lot-api");
  const serverLot = await api.getLot(lot.id);
  assert.equal(serverLot.title, "Серверный лот");
  assert.equal(serverLot.source, "server");
  await assert.rejects(api.deleteLot({ ...serverLot, status: "REJECTED" }), { status: 409 });
  await assert.rejects(api.deleteLot({ ...serverLot, status: "IN_EXCHANGE" }), { status: 409 });
  await api.deleteLot(serverLot);
  assert.deepEqual(calls, ["GET", "DELETE"]);
  assert.equal(fixtures.getFixtureLot(lot.id).status, "ACTIVE");
});

test("header selects only the current FAQ or owned lot workspace", () => {
  const { headerSelection } = environment().load("@/src/widgets/site-chrome/model/navigation");
  assert.equal(headerSelection("/login", null, false, false).faq, false);
  assert.equal(headerSelection("/register", null, false, false).faq, false);
  assert.equal(headerSelection("/faq", null, true, false).faq, true);
  assert.equal(headerSelection("/profile", null, true, false).lots, true);
  assert.equal(headerSelection("/profile", "settings", true, false).lots, false);
  assert.equal(headerSelection("/profile", "reviews", true, false).lots, false);
  assert.equal(headerSelection("/users/3", null, true, false).lots, false);
  assert.equal(headerSelection("/lots/43", null, true, false).lots, false);
  assert.equal(headerSelection("/lots/42", null, true, true).lots, true);
  assert.equal(headerSelection("/lots/42/edit", null, true, true).lots, true);
  assert.equal(headerSelection("/lots/new", null, true, false).lots, true);
});

test("lot progression validates only the current step and edits require meaningful changes", () => {
  const form = environment().load("@/src/_pages/lot/model/form");
  const initial = {
    ...form.initialValues(null, "Москва"),
    title: "Камера",
    description: "Камера в хорошем состоянии",
    categoryId: "1",
    cost: "12000",
    wantTypes: ["ANY"],
  };

  assert.equal(form.canContinueLotStep(1, true, false), true);
  assert.equal(form.canContinueLotStep(2, true, false), false);
  assert.equal(form.canContinueLotStep(1, false, true), false);
  assert.equal(form.hasFormChanges(initial, initial), false);
  assert.equal(
    form.hasFormChanges(
      { ...initial, title: "  Камера ", cost: "12000,00", keywords: ["Неактивное поле"] },
      initial,
    ),
    false,
  );
  assert.equal(
    form.hasFormChanges({ ...initial, description: "Другое описание камеры" }, initial),
    true,
  );
  assert.equal(
    form.hasFormChanges({ ...initial, wantTypes: ["KEYWORDS"], keywords: ["Книги"] }, initial),
    true,
  );
});

test("lot photo selection detects additions, removal and cover changes", () => {
  const env = environment();
  const model = env.load("@/src/_pages/lot/model/photos");
  const lot = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0];
  const photos = model.initialPhotos(lot);
  assert.equal(model.photosChanged(lot, photos), false);
  assert.equal(model.photosChanged(lot, photos.slice(1)), true);
  assert.equal(model.photosChanged(lot, [...photos].reverse()), true);
  assert.equal(model.photosChanged(lot, [...photos, { kind: "file", key: "new", file: {} }]), true);
});

test("photo deletion is explicit and subsequent saving only appends uploads", async () => {
  const calls = [];
  const env = environment(async (url, options) => {
    calls.push([new URL(url).pathname, options.method ?? "GET"]);
    if (options.method === "DELETE") {
      lot = { ...lot, photos: lot.photos.filter((photo) => photo.id !== 2) };

      return new Response(null, { status: 204 });
    }

    if (options.method === "PATCH")
      lot = { ...lot, photos: [...lot.photos, { id: 4, name: "new.png" }] };

    return Response.json({ data: lot });
  });

  let lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const api = env.load("@/src/entities/lot/api/lot-api");
  await api.deleteLotAttachment(lot, "photo", 2);
  const saved = await api.updateLot(lot, {
    title: lot.title, description: lot.description, category_id: 1, region: lot.region,
    type: lot.type, delivery_method: lot.delivery_method, estimated_cost: lot.estimated_cost,
  }, lot.wants, [new Blob(["photo"], { type: "image/png" })], [1, 3, null]);

  assert.deepEqual(Array.from(saved.photos, (photo) => photo.id), [1, 3, 4]);
  assert.deepEqual(calls.map((entry) => entry[1]), ["DELETE", "GET", "PATCH", "GET"]);
  assert.ok(calls[0][0].endsWith("/lots/42/photo/2"));
});

test("estimate marker stays within the scale and verdict follows the entered price", () => {
  const estimate = environment().load("@/src/_pages/lot/model/estimate");
  assert.equal(estimate.LOT_ESTIMATE.recommended, 27500);
  assert.equal(estimate.priceVerdict(28000), "Ваша оценка в рынке");
  assert.equal(estimate.priceVerdict(1000), "Ваша оценка ниже рынка");
  assert.equal(estimate.priceVerdict(50000), "Ваша оценка выше рынка");
  assert.equal(estimate.pricePosition(1), 2);
  assert.equal(estimate.pricePosition(99999999), 98);
  assert.ok(estimate.pricePosition(24000) < estimate.pricePosition(31000));
});

test("profile role takes priority over stale token claims, token is only the login fallback", () => {
  const env = environment();
  const model = env.load("@/src/entities/session/model/session");
  const token = (role) =>
    `header.${Buffer.from(JSON.stringify({ role, exp: 2_000_000_000 })).toString("base64url")}.signature`;

  model.writeSession({
    ...session,
    accessToken: token("USER"),
    user: { ...session.user, role: "ADMIN" },
  });
  assert.equal(model.readSession().user.role, "ADMIN");
  model.writeSession({ ...session, accessToken: token("ADMIN") });
  assert.equal(model.readSession().user.role, "ADMIN");
  const { accessTokenRole } = env.load("@/src/entities/session/model/role");
  assert.equal(accessTokenRole("malformed"), undefined);
  assert.equal(accessTokenRole(token("SUPERADMIN")), undefined);
  assert.equal(accessTokenRole("h.eyJyb2xlIjoiQURNSU4ifQ.s"), undefined);
});

test("admin user pagination validates transport fields and rejects duplicate identifiers", () => {
  const { parseUsersPage } = environment().load("@/src/features/administration/model/contracts");
  const user = {
    id: 2,
    name: "Анна",
    email: "anna@example.com",
    role: "USER",
    status: "FROZEN",
    email_confirmed: true,
    avatar_url: null,
    createdAt: "2026-10-20T10:00:00Z",
  };

  const page = { data: [user], meta: { page: 1, perPage: 20, total: 1 } };
  assert.equal(parseUsersPage(page).content[0].emailConfirmed, true);
  assert.equal(parseUsersPage(page).page, 0);
  assert.equal(parseUsersPage({ ...page, meta: { page: 2, perPage: 20, total: 21 } }).totalPages, 2);
  assert.equal(parseUsersPage({ data: [], meta: { page: 1, perPage: 20, total: 0 } }).totalPages, 0);
  assert.throws(() => parseUsersPage({ ...page, data: [{ ...user, role: "ROOT" }] }));
  assert.throws(() => parseUsersPage({ data: [user, user], meta: { ...page.meta, total: 2 } }));
  assert.throws(() => parseUsersPage({ ...page, meta: { ...page.meta, page: 0 } }));
  assert.throws(() => parseUsersPage({ ...page, data: [{ ...user, createdAt: "wrong" }] }));
});

test("admin users and moderation use protected one-based list contracts and propagate decision errors", async () => {
  const requests = [];
  const env = environment(async (url, options) => {
    requests.push({ url, options });
    if (url.includes("/admin/users?")) return Response.json({ data: [], meta: { page: 3, perPage: 20, total: 0 } });

    if (url.includes("/moderation/lots?")) return Response.json({ data: [], meta: { page: 2, per_page: 20, total: 0 } });

    if (url.endsWith("/reject")) return Response.json({ error: { message: "Лот уже проверен" } }, { status: 400 });

    return new Response(null, { status: 200 });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const api = env.load("@/src/features/administration/api/admin-api");
  assert.equal((await api.getAdminUsers(2, "Анна", "FROZEN")).page, 2);
  const query = new URL(requests[0].url).searchParams;
  assert.equal(query.get("page"), "3");
  assert.equal(query.get("per_page"), "20");
  assert.equal(query.get("q"), "Анна");
  assert.equal(query.get("status"), "FROZEN");
  assert.equal(requests[0].options.headers.get("Authorization"), "Bearer access");
  assert.equal((await api.getModerationLots(1)).page, 1);
  assert.ok(requests[1].url.includes("page=2&per_page=20"));
  await api.moderateLot(42, "approve");
  assert.equal(requests[2].options.method, "POST");
  assert.ok(requests[2].url.endsWith("/moderation/lots/42/approve"));
  await assert.rejects(() => api.moderateLot(42, "reject", "  Нечёткие фото  "), /Лот уже проверен/);
  assert.deepEqual(JSON.parse(requests[3].options.body), { reason: "Нечёткие фото" });
});

test("moderation queue rejects malformed and non-moderation lots without fabricating data", () => {
  const env = environment();
  const { parseModerationPage } = env.load("@/src/features/administration/model/contracts");
  const lot = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[1];
  const meta = { page: 1, per_page: 20, total: 1 };
  assert.equal(parseModerationPage({ data: [lot], meta }).content[0].source, "server");
  assert.throws(() => parseModerationPage({ data: [{ ...lot, status: "ACTIVE" }], meta }));
  assert.throws(() => parseModerationPage({ data: [lot, lot], meta: { ...meta, total: 2 } }));
  assert.throws(() => parseModerationPage({ data: [lot], meta: { ...meta, per_page: 0 } }));
  assert.throws(() => parseModerationPage({ data: [{ ...lot, photos: null }], meta }));
  assert.throws(() => parseModerationPage({
    data: [{ ...lot, owner: { id: lot.owner.id, name: lot.owner.name, rating: null } }],
    meta,
  }));
  assert.throws(() => parseModerationPage({
    data: [{ ...lot, owner: { ...lot.owner, review_statistics: { rating: 4, reviews_count: -1 } } }],
    meta,
  }));
});

test("immediate wish deletion preserves unsaved text, additions and remaining exchange choices", () => {
  const env = environment();
  const { initialValues, removeWantFromValues } = env.load("@/src/_pages/lot/model/form");
  const lot = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0];
  const saved = { id: 7, want_type: "KEYWORDS", keywords: "Объектив", target_category: null, target_lot: null };
  const values = { ...initialValues({ ...lot, wants: [saved] }, ""), title: "Несохранённое название", description: "Несохранённое описание", keywords: ["Объектив", "Новый вариант"], wantTypes: ["KEYWORDS", "LOT", "ANY"], targetLots: ["123"] };
  const next = removeWantFromValues(values, saved);
  assert.equal(next.title, values.title);
  assert.equal(next.description, values.description);
  assert.deepEqual([...next.keywords], ["Новый вариант"]);
  assert.deepEqual([...next.targetLots], ["123"]);
  assert.deepEqual([...next.wantTypes], ["KEYWORDS", "LOT", "ANY"]);
  assert.ok(!removeWantFromValues({ ...values, keywords: ["Объектив"] }, saved).wantTypes.includes("KEYWORDS"));
  const withoutLot = removeWantFromValues(next, { ...saved, want_type: "LOT", keywords: null, target_lot: "/lots/123" });
  assert.equal(withoutLot.targetLots.length, 0);
  assert.ok(withoutLot.wantTypes.includes("ANY"));
  assert.ok(!withoutLot.wantTypes.includes("LOT"));
});

test("lot categories show each category once when backend repeats child nodes", async () => {
  const leaf = { id: 3, name: "Фото", children: [] };
  const child = { id: 2, name: "Камеры", children: [leaf] };
  const parent = { id: 1, name: "Техника", children: [child] };
  const env = environment(async () => Response.json({ data: [leaf, child, parent] }));
  const categories = await env.load("@/src/entities/lot/api/lot-api").getLotCategories();
  assert.deepEqual(
    Array.from(categories, (category) => category.id),
    [3, 2, 1],
  );
  assert.equal(categories.find((category) => category.id === 3).name, "Фото");
  assert.deepEqual(Array.from(categories, (category) => category.depth), [2, 1, 0]);
});

test("lot category picker requests the active tree and flattens descendants", async () => {
  const requests = [];
  const env = environment(async (url) => {
    requests.push(url);

    return Response.json({
      data: [
        {
          id: 1,
          name: "Техника",
          isActive: true,
          children: [{ id: 2, name: "Камеры", isActive: true, children: [] }],
        },
      ],
    });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const categories = await env.load("@/src/entities/lot/api/lot-api").getLotCategories();
  assert.ok(requests[0].endsWith("/categories/active"));
  assert.deepEqual(
    Array.from(categories, (item) => item.id),
    [1, 2],
  );
});

test("admin categories flatten duplicated backend tree and prevent descendant parenting", () => {
  const { parseCategories, allowedParents } = environment().load(
    "@/src/features/administration/model/contracts",
  );

  const leaf = { id: 3, name: "Фото", slug: "photo", isActive: false, children: [] };
  const child = { id: 2, name: "Камеры", slug: "cameras", isActive: true, children: [leaf] };
  const parent = { id: 1, name: "Техника", slug: "tech", isActive: true, children: [child] };
  const categories = parseCategories({ data: [leaf, child, parent] });
  assert.equal(categories.length, 3);
  assert.equal(categories.find((item) => item.id === 3).isActive, false);
  assert.throws(() => parseCategories({ data: [{ ...leaf, isActive: undefined }] }));
  assert.equal(categories.find((item) => item.id === 3).parentId, 2);
  assert.equal(allowedParents(categories, 1).length, 0);
  assert.deepEqual(
    Array.from(allowedParents(categories, 2), (item) => item.id),
    [1],
  );
  assert.throws(() => parseCategories({ data: [{ ...leaf, id: "3" }] }));
});

test("administrative forms require a freeze reason and explicit category visibility", () => {
  const { reasonError, categoryErrors } = environment().load(
    "@/src/features/administration/model/contracts",
  );

  assert.ok(reasonError("  "));
  assert.ok(reasonError("x".repeat(501)));
  assert.equal(reasonError("Нарушение правил сервиса"), undefined);
  assert.ok(categoryErrors("Техника", "tech", "").visibility);
  assert.ok(categoryErrors("Техника", "Bad Slug", "true").slug);
  assert.ok(Object.values(categoryErrors("Техника", "tech-2", "false")).every((error) => !error));
});

test("admin freeze and category mutations use real protected API contracts", async () => {
  const requests = [];
  const env = environment(async (url, options) => {
    requests.push({ url, ...options });

    return new Response(null, { status: 204 });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const api = env.load("@/src/features/administration/api/admin-api");
  await api.setUserFrozen(2, true, "  Причина  ");
  await api.setUserFrozen(2, false, "");
  await api.saveAdminCategory(3, {
    name: "Техника",
    slug: "tech",
    parentId: null,
    isActive: false,
  });
  await api.hideAdminCategory(3);
  await api.deleteAdminCategory(3);
  assert.ok(requests[0].url.endsWith("/admin/users/2/freeze"));
  assert.equal(requests[0].method, "PATCH");
  assert.equal(requests[0].headers.get("Authorization"), "Bearer access");
  assert.deepEqual(JSON.parse(requests[0].body), { reason: "Причина" });
  assert.ok(requests[1].url.endsWith("/admin/users/2/unfreeze"));
  assert.equal(requests[1].body, undefined);
  assert.equal(requests[2].method, "PUT");
  assert.equal(JSON.parse(requests[2].body).isActive, false);
  assert.ok(requests[3].url.endsWith("/categories/3/soft"));
  assert.ok(requests[4].url.endsWith("/categories/3"));
  for (const request of requests.slice(3)) {
    assert.equal(request.method, "DELETE");
    assert.equal(request.headers.get("Authorization"), "Bearer access");
    assert.equal(request.body, undefined);
  }
});

test("public avatar URLs support guests and keep cache namespaces isolated", async () => {
  let requests = 0;
  const env = environment(async (_url, options) => {
    assert.equal(options.headers.has("Authorization"), false);
    requests += 1;

    return new Response(new Blob(["image"], { type: "image/png" }));
  });

  const sessionModel = env.load("@/src/entities/session/model/session");
  sessionModel.writeSession(session);
  const images = env.load("@/src/shared/api/files");
  assert.equal(images.getCachedProtectedImageUrl("avatar.png"), null);
  const [first, parallel] = await Promise.all([
    images.getProtectedImageUrl("avatar.png"),
    images.getProtectedImageUrl("avatar.png"),
  ]);

  assert.equal(first, parallel);
  assert.equal(requests, 1);
  assert.equal(images.getCachedProtectedImageUrl("avatar.png"), first);
  assert.equal(await images.getProtectedImageUrl("avatar.png"), first);
  sessionModel.writeSession({ ...session, refreshToken: "another-session" });
  assert.equal(images.getCachedProtectedImageUrl("avatar.png"), null);
  const second = await images.getProtectedImageUrl("avatar.png");
  assert.notEqual(second, first);
  assert.equal(requests, 2);
  sessionModel.clearSession();
  assert.equal(images.getCachedProtectedImageUrl("avatar.png"), null);
  const guest = await images.getProtectedImageUrl("avatar.png");
  assert.notEqual(guest, second);
  assert.equal(requests, 3);
});

test("avatar URL cache evicts and revokes old entries without keeping failed downloads", async () => {
  let fail = true;
  const env = environment(async () =>
    fail
      ? new Response(null, { status: 500 })
      : new Response(new Blob(["image"], { type: "image/png" })),
  );

  env.load("@/src/entities/session/model/session").writeSession(session);
  const images = env.load("@/src/shared/api/files");
  await assert.rejects(images.getProtectedImageUrl("first.png"));
  assert.equal(images.getCachedProtectedImageUrl("first.png"), null);
  fail = false;
  const first = await images.getProtectedImageUrl("first.png");
  for (let index = 0; index < 20; index++) await images.getProtectedImageUrl(`avatar-${index}.png`);

  assert.equal(images.getCachedProtectedImageUrl("first.png"), null);
  await assert.rejects(fetch(first));
});

test("exchange choices serialize every selected lot, category, free text and ANY independently", () => {
  const form = environment().load("@/src/_pages/lot/model/form");
  const values = {
    ...form.initialValues(null, "Москва"),
    title: "Камера",
    description: "Камера в хорошем состоянии",
    categoryId: "1",
    cost: "12000",
    wantTypes: ["ANY", "KEYWORDS", "CATEGORY", "LOT"],
    keywords: [" Велосипед или самокат "],
    targetCategoryIds: ["2", "3"],
    targetLots: ["42", "https://example.com/lots/43"],
  };

  assert.equal(Object.keys(form.validateLotForm(values, ["Москва"], [1, 2, 3], 1)).length, 0);
  const body = form.toMultipart(values, []);
  assert.deepEqual(
    Array.from({ length: 6 }, (_, index) => body.get(`wants[${index}].wantType`)),
    ["LOT", "LOT", "CATEGORY", "CATEGORY", "KEYWORDS", "ANY"],
  );
  assert.equal(body.get("wants[1].targetLot"), "43");
  assert.equal(body.get("wants[3].targetCategoryId"), "3");
  assert.equal(body.get("wants[4].keywords"), "Велосипед или самокат");
  assert.equal(body.has("wants[5].targetCategoryId"), false);
  const onlyAny = form.toMultipart({ ...values, wantTypes: ["ANY"] }, []);
  assert.deepEqual(
    [...onlyAny.keys()].filter((key) => key.startsWith("wants")),
    ["wants[0].wantType"],
  );
  assert.ok(form.validateLotForm({ ...values, wantTypes: [] }, ["Москва"], [1, 2, 3], 1).wantTypes);
  const invalid = form.validateLotForm(
    { ...values, keywords: [], targetCategoryIds: [], targetLots: ["42", "/lots/42"] },
    ["Москва"],
    [1, 2, 3],
    1,
  );

  assert.ok(invalid.keywords && invalid.targetCategoryIds && invalid.targetLots);
});

test("exchange drafts migrate a single legacy choice and preserve new multiple choices", () => {
  const form = environment().load("@/src/_pages/lot/model/form");
  const base = form.initialValues(null, "Москва");
  delete base.wantTypes;
  delete base.targetLots;
  delete base.targetCategoryIds;
  const migrated = form.readFormValues({
    ...base,
    wantType: "LOT",
    targetCategoryId: "",
    targetLot: "/lots/42",
  });

  assert.deepEqual(Array.from(migrated.wantTypes), ["LOT"]);
  assert.deepEqual(Array.from(migrated.targetLots), ["42"]);
  assert.equal("wantType" in migrated, false);
  const multiple = {
    ...base,
    wantTypes: ["CATEGORY", "KEYWORDS", "ANY"],
    targetCategoryIds: ["2", "3"],
    targetLots: [],
  };

  assert.equal(form.readFormValues(multiple), multiple);
  assert.equal(form.readFormValues({ ...multiple, wantTypes: ["CATEGORY", "CATEGORY"] }), null);
  assert.equal(form.readFormValues({ ...multiple, targetLots: [null] }), null);
});

test("existing lot restores every exchange choice and dirty state ignores selection order", () => {
  const form = environment().load("@/src/_pages/lot/model/form");
  const wants = [
    { want_type: "CATEGORY", target_category: { id: 2, name: "Книги" } },
    { want_type: "CATEGORY", target_category: { id: 3, name: "Спорт" } },
    { want_type: "LOT", target_lot: "42" },
    { want_type: "LOT", target_lot: "43" },
    { want_type: "KEYWORDS", keywords: "Велосипед" },
    { want_type: "ANY" },
  ];

  const values = form.initialValues(
    { category: { id: 1 }, estimated_cost: 12000, wants },
    "Москва",
  );

  assert.equal(form.formWants(values, []).length, 6);
  const reordered = {
    ...values,
    wantTypes: [...values.wantTypes].reverse(),
    targetCategoryIds: ["3", "2"],
    targetLots: ["/lots/43", "42"],
  };

  assert.equal(form.hasFormChanges(reordered, values), false);
  assert.equal(form.hasFormChanges({ ...values, wantTypes: ["ANY"] }, values), true);
  assert.equal(form.hasFormChanges({ ...values, wantTypes: ["ANY"] }, values, false), false);
  assert.equal(
    form.hasFormChanges(
      { ...values, wantTypes: ["ANY"], keywords: ["Скрытый текст"] },
      { ...values, wantTypes: ["ANY"] },
    ),
    false,
  );
});

test("category rows group descendants beneath each parent with increasing depth", () => {
  const { categoryRows } = environment().load("@/src/features/administration/model/category-tree");
  const category = (id, parentId) => ({
    id,
    parentId,
    name: `Category ${id}`,
    slug: `category-${id}`,
  });

  const rows = categoryRows([
    category(4, 3),
    category(2, 1),
    category(5, null),
    category(3, 2),
    category(1, null),
    category(6, 1),
  ]);

  assert.deepEqual(
    Array.from(rows, ({ category, depth }) => [category.id, depth]),
    [
      [5, 0],
      [1, 0],
      [2, 1],
      [3, 2],
      [4, 3],
      [6, 1],
    ],
  );
  assert.equal(rows.filter(({ category }) => category.id === 4)[0].depth, 3);
});

test("category rows keep orphaned and cyclic branches visible exactly once", () => {
  const { categoryRows } = environment().load("@/src/features/administration/model/category-tree");
  const categories = [
    { id: 1, parentId: 2 },
    { id: 2, parentId: 1 },
    { id: 3, parentId: 99 },
  ];

  const rows = categoryRows(categories);
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(({ category }) => category.id)).size, 3);
  assert.equal(rows.find(({ category }) => category.id === 3).depth, 0);
});

test("target lot references accept only positive safe identifiers and supported links", () => {
  const form = environment().load("@/src/_pages/lot/model/form");
  for (const value of ["42", " /lots/42/ ", "https://example.com/lots/42"])
    assert.equal(form.parseTargetLot(value), "42");

  for (const value of [
    "0",
    "-1",
    "1.5",
    "text",
    "https://example.com/profile/42",
    "9007199254740992",
  ])
    assert.equal(form.parseTargetLot(value), null);
});

test("catalog query validates URL values and preserves applied filters", () => {
  const { load } = environment();
  const { readCatalogQuery, catalogParams, catalogQueryFromParams } = load(
    "@/src/features/catalog/model/catalog",
  );

  const query = readCatalogQuery(
    new URLSearchParams(
      "q=  кресло  &category=12&type=PRODUCT&min=100&max=25000&delivery=1&sort=rating&page=2",
    ),
  );

  assert.equal(query.q, "кресло");
  assert.equal(query.page, 2);
  assert.equal(query.category, "12");
  assert.equal(query.delivery, true);
  const roundtrip = readCatalogQuery(new URLSearchParams(catalogParams(query)));
  assert.equal(JSON.stringify(roundtrip), JSON.stringify(query));
  assert.equal(
    catalogQueryFromParams({ sort: "price-asc", q: ["лампа", "кресло"] }).sort,
    "price-asc",
  );
  assert.equal(catalogQueryFromParams({ q: ["лампа", "кресло"] }).q, "лампа");
  assert.equal(readCatalogQuery(new URLSearchParams("page=101")).page, 101);
  const invalid = readCatalogQuery(
    new URLSearchParams("category=-4&type=INVALID&min=-1&max=abc&page=Infinity&sort=unknown"),
  );

  assert.equal(invalid.category, "");
  assert.equal(invalid.type, "");
  assert.equal(invalid.min, "");
  assert.equal(invalid.max, "");
  assert.equal(invalid.page, 1);
  assert.equal(invalid.sort, "newest");
  assert.equal(readCatalogQuery(new URLSearchParams()).sort, "newest");
  assert.equal(readCatalogQuery(new URLSearchParams("sort=suitable")).sort, "newest");
  assert.equal(readCatalogQuery(new URLSearchParams("sort=oldest")).sort, "oldest");
});

test("catalog price validation handles zero, invalid numbers and reversed ranges", () => {
  const { load } = environment();
  const { priceErrors } = load("@/src/features/catalog/model/catalog");
  assert.equal(priceErrors("0", "9999999999").max, "");
  assert.ok(priceErrors("100", "99").max);
  for (const value of ["-1", "1.5", "1e3", "10000000000", " "])
    assert.ok(priceErrors(value, "").min);

  assert.equal(priceErrors("", "").min, "");
});

test("catalog searches the complete source and combines filters before pagination", () => {
  const { load } = environment();
  const { readCatalogQuery, selectCatalogItems } = load("@/src/features/catalog/model/catalog");
  const { CATALOG_ITEMS, RECOMMENDED_ITEMS } = load("@/src/entities/lot/model/discovery");
  const query = (params = "") => readCatalogQuery(new URLSearchParams(params));
  assert.ok(CATALOG_ITEMS.length > 12);
  assert.equal(selectCatalogItems(CATALOG_ITEMS, query("q=Реставрация"))[0].type, "SERVICE");
  assert.ok(selectCatalogItems(CATALOG_ITEMS, query("q=кресло")).length >= 4);
  const filtered = selectCatalogItems(
    CATALOG_ITEMS,
    query("category=20&region=Москва&type=PRODUCT&delivery=1&min=4000&max=5000"),
    [{ id: 20, name: "Дом и уют", parentId: null, depth: 0 }],
  );

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].title, "Настольная лампа");
  assert.equal(selectCatalogItems(CATALOG_ITEMS, query("q=несуществующийлот")).length, 0);
  assert.ok(RECOMMENDED_ITEMS.every((item) => item.recommended));
  assert.ok(!RECOMMENDED_ITEMS.some((item) => item.id === "lot-2"));
});

test("catalog sorts by price, date and rating with unrated owners last", () => {
  const { load } = environment();
  const { readCatalogQuery, selectCatalogItems, resultLabel } = load(
    "@/src/features/catalog/model/catalog",
  );

  const { CATALOG_ITEMS } = load("@/src/entities/lot/model/discovery");
  for (const sort of ["price-asc", "price-desc", "oldest", "newest", "rating"]) {
    const items = selectCatalogItems(
      CATALOG_ITEMS,
      readCatalogQuery(new URLSearchParams(`sort=${sort}`)),
    );

    for (let index = 1; index < items.length; index++) {
      const a = items[index - 1];
      const b = items[index];
      if (sort === "price-asc") assert.ok(a.cost <= b.cost);

      if (sort === "price-desc") assert.ok(a.cost >= b.cost);

      if (sort === "oldest") assert.ok(Date.parse(a.publishedAt) <= Date.parse(b.publishedAt));

      if (sort === "newest") assert.ok(Date.parse(a.publishedAt) >= Date.parse(b.publishedAt));

      if (sort === "rating") assert.ok((a.rating ?? -1) >= (b.rating ?? -1));
    }
  }

  assert.equal(resultLabel(1), "1 предложение");
  assert.equal(resultLabel(12), "12 предложений");
  assert.equal(resultLabel(22), "22 предложения");
});

test("active category tree preserves true roots and rejects cycles and bad payloads", () => {
  const { load } = environment();
  const { parseActiveCategories } = load("@/src/entities/category/model/category");
  const child = { id: 2, name: "Камеры", children: [], isActive: true };
  const categories = parseActiveCategories({
    data: [child, { id: 1, name: "Техника", children: [child] }],
  });

  assert.equal(categories.length, 2);
  assert.equal(categories.find((item) => item.id === 2).parentId, 1);
  assert.equal(categories.filter((item) => item.parentId === null).length, 1);
  assert.throws(() =>
    parseActiveCategories({
      data: [{ id: 1, name: "X", children: [{ id: 1, name: "Y", children: [] }] }],
    }),
  );
  assert.throws(() => parseActiveCategories({ data: [{ id: -1, name: "X", children: [] }] }));
  assert.equal(
    parseActiveCategories({ data: [{ id: 1, name: "X", isActive: false, children: [] }] }).length,
    0,
  );
});

test("public categories share cached requests across sessions and retry rejected requests", async () => {
  let calls = 0;
  let fail = false;
  const { load, storage } = environment(async () => {
    calls++;

    return new Response(
      JSON.stringify(
        fail
          ? { error: { message: "Нет доступа" } }
          : { data: [{ id: 1, name: "Техника", children: [] }] },
      ),
      { status: fail ? 403 : 200 },
    );
  });

  const api = load("@/src/entities/category/api/category-api");
  await Promise.all([api.getActiveCategories(), api.getActiveCategories()]);
  assert.equal(calls, 1);
  const { SESSION_KEY } = load("@/src/shared/lib/session-storage");
  storage.set(SESSION_KEY, JSON.stringify(session));
  await api.getActiveCategories();
  assert.equal(calls, 1);
  api.clearCategoryCache();
  fail = true;
  await assert.rejects(api.getActiveCategories(), /Нет доступа/);
  fail = false;
  await api.getActiveCategories();
  assert.equal(calls, 3);
});

test("catalog category filters use real ids and include descendants", () => {
  const { load } = environment();
  const { selectCatalogItems, readCatalogQuery, catalogParams } = load(
    "@/src/features/catalog/model/catalog",
  );

  const { CATALOG_ITEMS } = load("@/src/entities/lot/model/discovery");
  const categories = [
    { id: 100, name: "Для дома", parentId: null, depth: 0 },
    { id: 200, name: "Дом и уют", parentId: 100, depth: 1 },
  ];

  const query = readCatalogQuery(new URLSearchParams("category=100"));
  const items = selectCatalogItems(CATALOG_ITEMS, query, categories);
  assert.ok(items.length > 0);
  assert.ok(items.every((item) => item.category === "Дом и уют"));
  assert.equal(
    readCatalogQuery(new URLSearchParams("category=9007199254740992")).category,
    "",
  );
  assert.ok(!catalogParams(query).includes("demo"));
});

test("catalog detail routes resolve complete lots without requesting backend ids", () => {
  const { load } = environment(() => {
    throw new Error("Local catalog detail must not request backend");
  });

  const { CATALOG_ITEMS, getCatalogLot } = load("@/src/entities/lot/model/discovery");
  const { isLot } = load("@/src/entities/lot/model/validation");
  for (const item of CATALOG_ITEMS) {
    const lot = getCatalogLot(item.id);
    assert.ok(isLot(lot));
    assert.equal(lot.title, item.title);
    assert.equal(lot.description, item.description);
    assert.equal(lot.photos[0].name, item.image);
    assert.equal(lot.estimated_cost, item.cost);
    assert.equal(lot.region, item.region);
    assert.equal(lot.owner.review_statistics.rating, item.rating);
  }

  assert.equal(getCatalogLot("1"), undefined);
  assert.equal(getCatalogLot("lot-999999"), undefined);
  assert.equal(getCatalogLot("../profile"), undefined);
});

test("catalog batches show four items on mobile and follow desktop grid breakpoints", () => {
  const { load } = environment();
  const { getCatalogPageSize } = load("@/src/features/catalog/model/page-size");
  for (const [width, pageSize] of [
    [320, 4],
    [600, 4],
    [601, 4],
    [1100, 4],
    [1101, 6],
    [1440, 6],
    [1599, 6],
    [1600, 8],
    [1920, 8],
    [2560, 8],
  ]) {
    assert.equal(getCatalogPageSize(width), pageSize, `width ${width}`);
  }
});

test("category dictionaries load without authorization or token renewal", async () => {
  for (const signedIn of [false, true]) {
    const requests = [];
    const { load, storage } = environment(async (url, options) => {
      requests.push({ url, headers: new Headers(options.headers) });

      return Response.json({ data: [{ id: 1, name: "Техника", children: [] }] });
    });

    const { SESSION_KEY } = load("@/src/shared/lib/session-storage");
    if (signedIn) storage.set(SESSION_KEY, JSON.stringify(session));

    await load("@/src/entities/category/api/category-api").getActiveCategories();
    await load("@/src/entities/lot/api/lot-api").getLotCategories();
    assert.equal(requests.length, 2);
    assert.ok(requests.every(({ url, headers }) => url.endsWith("/categories/active") && !headers.has("Authorization")));
  }
});

test("public category failures do not renew or clear an existing session", async () => {
  const requests = [];
  const { load, storage } = environment(async (url) => {
    requests.push(url);

    return Response.json({ error: { message: "Справочник временно недоступен" } }, { status: 401 });
  });

  const { SESSION_KEY } = load("@/src/shared/lib/session-storage");
  storage.set(SESSION_KEY, JSON.stringify(session));
  await assert.rejects(load("@/src/entities/category/api/category-api").getActiveCategories(), /Справочник временно недоступен/);
  await assert.rejects(load("@/src/entities/lot/api/lot-api").getLotCategories(), /Справочник временно недоступен/);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((url) => url.endsWith("/categories/active")));
  assert.equal(storage.get(SESSION_KEY), JSON.stringify(session));
});

test("lot access denial explains the new backend code without hiding server text", async () => {
  for (const message of [null, "Лот доступен только владельцу"]) {
    const { load } = environment(async () => Response.json({
      error: { code: "LOT_FORBIDDEN", message },
    }, { status: 403 }));

    await assert.rejects(load("@/src/shared/api/client").apiRequest("/lots/42"), (error) =>
      error.status === 403 && error.code === "LOT_FORBIDDEN" &&
      error.message === (message ?? "У вас нет доступа к этому лоту"),
    );
  }
});

test("keyword tags validate duplicates and limits and serialize as separate wishes", () => {
  const env = environment();
  const form = env.load("@/src/_pages/lot/model/form");
  const { keywordError } = env.load("@/src/_pages/lot/model/keywords");
  assert.ok(keywordError("а", []));
  assert.ok(keywordError(" КНИГИ ", ["Книги"]));
  assert.ok(keywordError("Фотоаппарат", ["x".repeat(295)]));
  assert.ok(keywordError("Новый тег", Array.from({ length: 10 }, (_, index) => `Тег ${index}`)));
  assert.equal(keywordError("Объектив", ["Книги"]), undefined);
  const initial = form.initialValues(null, "Москва");
  const values = { ...initial, wantTypes: ["KEYWORDS"], keywords: ["Объектив", "Плёнка", "Instax"] };
  const body = form.toMultipart(values, []);
  assert.deepEqual([0, 1, 2].map((index) => body.get(`wants[${index}].keywords`)), values.keywords);
  assert.equal(form.hasFormChanges({ ...values, keywords: [...values.keywords].reverse() }, values), false);
  const old = form.readFormValues({ ...values, keywords: "Книги; журналы или учебники" });
  assert.deepEqual(Array.from(old.keywords), ["Книги; журналы или учебники"]);
  assert.equal(form.readFormValues({ ...values, keywords: [null] }), null);
  assert.equal(form.readFormValues({ ...values, keywords: ["x".repeat(301)] }), null);
});

test("lot API accepts photo ids without order and appends new uploads with multipart", async () => {
  const env = environment(async (url, options) => {
    assert.ok(url.endsWith("/lots/42"));
    assert.equal(options.method, "PATCH");
    assert.ok(options.body instanceof FormData);
    assert.equal(options.body.get("deliveryMethod"), "BOTH");
    assert.equal(options.body.getAll("photos").length, 1);
    assert.equal(options.headers.has("Content-Type"), false);
    assert.equal([...options.body.keys()].some((key) => key.startsWith("wants")), false);

    return Response.json({ data: lot });
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const validate = env.load("@/src/entities/lot/model/validation").isLot;
  assert.equal(validate(lot), true);
  assert.equal(validate({ ...lot, photos: [{ order: 1, name: "old.png" }] }), false);
  assert.equal(validate({ ...lot, photos: [{ id: -1, name: "bad.png" }] }), false);
  const upload = new Blob(["photo"], { type: "image/png" });
  await env.load("@/src/entities/lot/api/lot-api").updateLot(lot, {
    title: lot.title, description: lot.description, category_id: 1, region: lot.region,
    type: lot.type, delivery_method: "BOTH", estimated_cost: 1000,
  }, lot.wants, [upload]);
});

test("public catalog maps the real paginated DTO, caches pages and rejects malformed metadata", async () => {
  let calls = 0;
  const env = environment(async (url, options) => {
    calls++;
    const params = new URL(url).searchParams;
    assert.equal(params.get("category_id"), "2");
    assert.equal(params.get("sort"), "cost_asc");
    assert.equal(params.get("status"), "ACTIVE");
    assert.equal(params.has("is_mine"), false);
    assert.equal(params.get("page"), "1");
    assert.equal(params.get("per_page"), "6");
    assert.equal(options.headers.has("Authorization"), false);

    return Response.json({ data: [lot], meta: { page: 1, per_page: 6, total: 7 } });
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const api = env.load("@/src/entities/lot/api/catalog-api");
  const query = { category_id: "2", sort: "cost_asc", page: 1, per_page: 6 };
  const page = await api.getCatalogPage(query);
  assert.equal(page.total, 7);
  assert.equal(page.items[0].id, "42");
  assert.equal(page.items[0].image, lot.photos[0].name);
  assert.equal(page.items[0].rating, lot.owner.review_statistics.rating);
  assert.equal((await api.getCatalogPage(query)).items[0].id, "42");
  assert.equal(calls, 1);
  env.load("@/src/entities/lot/api/lot-list-api").invalidateLotLists();
  await api.getCatalogPage(query);
  assert.equal(calls, 2);
  const invalid = environment(async () => Response.json({ data: [lot], meta: { page: 0, per_page: 6, total: 1 } }));
  await assert.rejects(invalid.load("@/src/entities/lot/api/catalog-api").getCatalogPage(query));
});

test("authenticated catalog requests server exclusion and isolates pages by account", async () => {
  const requests = [];
  const env = environment(async (url, options) => {
    const params = new URL(url).searchParams;
    const token = options.headers.get("Authorization");
    requests.push(token);
    assert.equal(params.get("status"), "ACTIVE");
    assert.equal(params.has("by_user"), false);
    assert.equal(params.has("is_mine"), token !== null);
    if (token) assert.equal(params.get("is_mine"), "false");

    const firstAccount = token === "Bearer access";
    const lot = firstAccount ? otherLot : ownLot;

    return Response.json({ data: [lot], meta: { page: 1, per_page: 6, total: token ? 1 : 7 } });
  });

  const fixture = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0];
  const ownLot = { ...fixture, id: 42 };
  const otherLot = { ...fixture, id: 43, owner: { ...fixture.owner, id: 2 } };
  const { getCatalogPage } = env.load("@/src/entities/lot/api/catalog-api");
  const { writeSession } = env.load("@/src/entities/session/model/session");
  const query = { sort: "date_desc", page: 1, per_page: 6 };

  writeSession(session);
  const first = await getCatalogPage(query, 1);
  assert.equal(first.items[0].id, "43");
  assert.equal(first.total, 1);
  assert.equal(first.hasMore, false);
  await getCatalogPage(query, 1);

  writeSession({ ...session, accessToken: "other-access", user: { ...session.user, id: 2 } });
  await assert.rejects(getCatalogPage(query, 1), { status: 401 });
  assert.equal((await getCatalogPage(query, 2)).items[0].id, "42");
  const publicPage = await getCatalogPage(query);
  assert.equal(publicPage.total, 7);
  assert.equal(publicPage.hasMore, true);
  assert.deepEqual(requests, ["Bearer access", "Bearer other-access", null]);
});

test("authenticated catalog rejects and evicts a response containing the viewer's lot", async () => {
  let calls = 0;
  const env = environment(async () => {
    calls++;

    return Response.json(calls === 1
      ? { data: [ownLot], meta: { page: 1, per_page: 6, total: 1 } }
      : { data: [], meta: { page: 1, per_page: 6, total: 0 } });
  });

  const ownLot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  env.load("@/src/entities/session/model/session").writeSession(session);
  const { getCatalogPage } = env.load("@/src/entities/lot/api/catalog-api");
  const query = { sort: "date_desc", page: 1, per_page: 6 };

  await assert.rejects(getCatalogPage(query, 1), { status: 502 });
  assert.equal((await getCatalogPage(query, 1)).total, 0);
  assert.equal(calls, 2);
});

test("profile lot list uses the real owner and status filters and isolates authenticated cache", async () => {
  let calls = 0;
  const env = environment(async (url, options) => {
    calls++;
    const params = new URL(url).searchParams;
    assert.equal(params.get("by_user"), "1");
    assert.equal(params.get("status"), "ACTIVE|MODERATION");
    assert.equal(params.has("is_mine"), false);
    assert.equal(options.headers.has("Authorization"), calls === 1);

    return Response.json({ data: [{ ...lot, owner: { ...lot.owner, id: calls === 1 ? 1 : 2 } }], meta: { page: 1, per_page: 12, total: 1 } });
  });

  const lot = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[1];
  env.load("@/src/entities/session/model/session").writeSession(session);
  const { getLotList } = env.load("@/src/entities/lot/api/lot-list-api");
  const query = { by_user: 1, statuses: ["ACTIVE", "MODERATION"], page: 1, per_page: 12 };
  const result = await getLotList(query, 1);
  assert.equal(result.lots[0].source, "server");
  assert.equal(result.total, 1);
  assert.equal(await getLotList(query, 1), result);
  await assert.rejects(getLotList(query), { status: 502 });
  assert.equal(calls, 2);
});

test("own lot lists use is_mine and accept only the authenticated owner's lots", async () => {
  let calls = 0;
  const env = environment(async (url, options) => {
    calls++;
    const params = new URL(url).searchParams;
    assert.equal(params.get("is_mine"), "true");
    assert.equal(params.has("by_user"), false);
    assert.ok(options.headers.has("Authorization"));

    return Response.json({
      data: [{ ...lot, owner: { ...lot.owner, id: calls === 1 ? 2 : 1 } }],
      meta: { page: 1, per_page: 12, total: 1 },
    });
  });

  const lot = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0];
  env.load("@/src/entities/session/model/session").writeSession({ ...session, user: { ...session.user, status: "FROZEN" } });
  const { getLotList } = env.load("@/src/entities/lot/api/lot-list-api");
  const query = { is_mine: true, statuses: ["ACTIVE"], page: 1, per_page: 12 };

  await assert.rejects(getLotList(query), { status: 401 });
  await assert.rejects(getLotList(query, 1), { status: 502 });
  assert.equal((await getLotList(query, 1)).lots[0].owner.id, 1);
  assert.equal(calls, 2);
});

test("own lot pages expose all status counters independently of the selected filter", async () => {
  const counts = { DRAFT: 0, MODERATION: 2, REJECTED: 1, ACTIVE: 3, ARCHIVED: 0, IN_EXCHANGE: 1, COMPLETED: 5, DELETED: 4 };
  let calls = 0;
  const env = environment(async (url) => {
    calls++;
    const params = new URL(url).searchParams;
    assert.equal(params.get("status"), "ARCHIVED");
    const status_counts = calls === 1 ? { ...counts, ACTIVE: -1 } : counts;

    return Response.json({ data: [], meta: { page: 1, per_page: 12, total: 0, status_counts } });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const { getLotList } = env.load("@/src/entities/lot/api/lot-list-api");
  const query = { is_mine: true, statuses: ["ARCHIVED"], page: 1, per_page: 12 };

  await assert.rejects(getLotList(query, 1), { status: 502 });
  const result = await getLotList(query, 1);
  assert.equal(result.total, 0);
  assert.deepEqual({ ...result.statusCounts }, counts);
  assert.equal(await getLotList(query, 1), result);
  assert.equal(calls, 2);
});

test("server profile role overrides a stale administrative token and rejects unknown roles", async () => {
  let role = "USER";
  const env = environment(async () => Response.json({ data: { ...session.user, email_confirmed: true, role, review_statistics: { rating: null, reviews_count: 0 } } }));
  const model = env.load("@/src/entities/session/model/session");
  model.writeSession({ ...session, accessToken: `h.${Buffer.from(JSON.stringify({ role: "ADMIN", exp: 2_000_000_000 })).toString("base64url")}.s` });
  const api = env.load("@/src/entities/session/api/profile");
  await api.updateSessionProfile();
  assert.equal(model.readSession().user.role, "USER");
  role = "SUPERADMIN";
  await assert.rejects(api.updateSessionProfile());
  assert.equal(model.readSession().user.role, "USER");
});

test("legacy local photo order and rating migrate without losing the saved lot", () => {
  const env = environment();
  const fixtures = env.load("@/src/entities/lot/model/fixtures");
  const lot = fixtures.createDemoLots(1, "User", "Москва")[0];
  const legacyOwner = { id: lot.owner.id, name: lot.owner.name, rating: 14 / 3 };
  env.storage.set("exchange.lot-fixtures.v1", JSON.stringify([{
    ...lot,
    owner: legacyOwner,
    title: "Сохранённое изменение",
    photos: [{ order: 2, name: "second.png" }, { order: 1, name: "first.png" }],
  }]));
  const migrated = fixtures.getFixtureLot(lot.id);
  assert.equal(migrated.title, "Сохранённое изменение");
  assert.deepEqual(Array.from(migrated.photos, (photo) => photo.name), ["first.png", "second.png"]);
  assert.ok(migrated.photos.every((photo) => photo.id > 0 && !("order" in photo)));
  assert.deepEqual({ ...migrated.owner.review_statistics }, { rating: 14 / 3, reviews_count: 3 });
  fixtures.saveFixtureLot(migrated);
  const [saved] = JSON.parse(env.storage.get("exchange.lot-fixtures.v1"));
  assert.equal("rating" in saved.owner, false);
});

test("catalog sends selected rating and delivery filters without a frontend availability gate", () => {
  const env = environment();
  const model = env.load("@/src/features/catalog/model/catalog");
  const { serverCatalogRequest } = env.load("@/src/features/catalog/model/server-request");
  const query = model.readCatalogQuery(new URLSearchParams("sort=rating&delivery=1"));
  const request = serverCatalogRequest(query, 2, 6);
  assert.equal(request.sort, "rating");
  assert.equal(request.delivery, true);
  assert.equal(request.pickup, false);
  assert.equal(request.page, 2);
  assert.equal(serverCatalogRequest({ ...query, delivery: false, pickup: true }, 1, 6).pickup, true);
  assert.equal(serverCatalogRequest({ ...query, pickup: true }, 1, 6).delivery, true);
  assert.equal(serverCatalogRequest({ ...query, pickup: true }, 1, 6).pickup, true);
});

test("lot edits append only new wishes and require separate explicit deletion", async () => {
  const env = environment(async (_url, options) => {
    if (options.method === "PATCH") {
      assert.equal(options.body.has("wants[1].wantType"), false);
      if (options.body.has("wants[0].keywords")) {
        assert.equal(options.body.get("wants[0].keywords"), "Самокат");
        lot = { ...lot, wants: [...lot.wants, added] };
      }
    }

    return Response.json({ data: lot });
  });

  let lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const added = { want_type: "KEYWORDS", keywords: "Самокат", target_category: null, target_lot: null };
  const body = { title: lot.title, description: lot.description, category_id: 1, region: lot.region,
    type: lot.type, delivery_method: lot.delivery_method, estimated_cost: lot.estimated_cost };

  const api = env.load("@/src/entities/lot/api/lot-api");
  const saved = await api.updateLot(lot, body, [...lot.wants, added]);
  assert.equal(saved.wants.length, 2);
  await assert.rejects(api.updateLot(saved, body, [added]), (error) => error.status === 409 && error.message.includes("отдельно"));
});

test("guest lot reads send no authorization and preserve access errors without token renewal", async () => {
  let denied = false;
  const env = environment(async (url, options) => {
    assert.ok(url.endsWith("/lots/42"));
    assert.equal(options.headers.has("Authorization"), false);

    return denied
      ? Response.json({ error: { code: "LOT_FORBIDDEN" } }, { status: 403 })
      : Response.json({ data: lot });
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const api = env.load("@/src/entities/lot/api/lot-api");
  assert.equal((await api.getLot(42)).id, 42);
  denied = true;
  const other = environment(async () => Response.json({ error: { code: "LOT_FORBIDDEN" } }, { status: 403 }));
  await assert.rejects(other.load("@/src/entities/lot/api/lot-api").getLot(42), (error) => error.status === 403);
});

test("catalog serializes delivery and pickup as independent backend flags", async () => {
  const env = environment(async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get("delivery"), "true");
    assert.equal(params.get("pickup"), "false");
    assert.equal(params.has("delivery_method"), false);

    return Response.json({ data: [], meta: { page: 1, per_page: 6, total: 0 } });
  });

  await env.load("@/src/entities/lot/api/catalog-api").getCatalogPage({ delivery: true, pickup: false, sort: "date_desc", page: 1, per_page: 6 });
});

test("wish deletion uses its id separately and PATCH never hides deletion requests", async () => {
  const methods = [];
  const retained = { id: 7, want_type: "ANY", keywords: null, target_category: null, target_lot: null };
  const removed = { id: 8, want_type: "KEYWORDS", keywords: "Камера", target_category: null, target_lot: null };
  const env = environment(async (url, options) => {
    methods.push(options.method ?? "GET");
    if (options.method === "DELETE") {
      assert.ok(url.endsWith("/lots/42/want/8"));
      lot = { ...lot, wants: [retained] };

      return new Response(null, { status: 204 });
    }

    if (options.method === "PATCH") assert.equal(options.body.has("wants[0].wantType"), false);

    return Response.json({ data: lot });
  });

  let lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42, wants: [retained, removed] };
  const api = env.load("@/src/entities/lot/api/lot-api");
  const body = { title: lot.title, description: lot.description, category_id: 1, region: lot.region,
    type: lot.type, delivery_method: lot.delivery_method, estimated_cost: lot.estimated_cost };

  await assert.rejects(api.updateLot(lot, body, [retained]), (error) => error.status === 409);
  assert.deepEqual(methods, ["GET"]);
  await api.deleteLotAttachment(lot, "want", removed.id);
  const saved = await api.updateLot(lot, body, lot.wants);
  assert.deepEqual(methods, ["GET", "DELETE", "PATCH"]);
  assert.equal(saved.wants[0].id, 7);
});

test("avatar deletion calls the explicit endpoint and synchronizes the returned profile", async () => {
  const env = environment(async (url, options) => {
    assert.ok(url.endsWith("/users/me/avatar"));
    assert.equal(options.method, "DELETE");
    assert.equal(options.body, undefined);
    assert.equal(options.headers.has("Content-Type"), false);

    return Response.json({ data: { ...session.user, avatar_url: null, email_confirmed: true, role: "USER", review_statistics: { rating: null, reviews_count: 0 } } });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession({ ...session, user: { ...session.user, avatarUrl: "previous.png" } });
  const saved = await env.load("@/src/entities/session/api/profile").deleteSessionAvatar();
  assert.equal(saved.avatarUrl, null);
  assert.equal(model.readSession().user.avatarUrl, null);
});

test("failed avatar deletion preserves the session and the server error message", async () => {
  const env = environment(async () => Response.json({ error: { message: "Удаление недоступно" } }, { status: 409 }));
  const model = env.load("@/src/entities/session/model/session");
  model.writeSession({ ...session, user: { ...session.user, avatarUrl: "previous.png" } });
  await assert.rejects(env.load("@/src/entities/session/api/profile").deleteSessionAvatar(), (error) => error.message === "Удаление недоступно");
  assert.equal(model.readSession().user.avatarUrl, "previous.png");
});

test("full photo replacement and cover changes fail before any mutation", async () => {
  const methods = [];
  const env = environment(async (_url, options) => {
    methods.push(options.method ?? "GET");

    return Response.json({ data: lot });
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const api = env.load("@/src/entities/lot/api/lot-api");
  const body = { title: lot.title, description: lot.description, category_id: 1, region: lot.region,
    type: lot.type, delivery_method: lot.delivery_method, estimated_cost: lot.estimated_cost };

  for (const order of [[null], [3, 2, 1]])
    await assert.rejects(api.updateLot(lot, body, lot.wants, [], order), (error) => error.status === 409);

  assert.deepEqual(methods, ["GET", "GET"]);
});

test("deleting the last saved photo or wish never sends a request", async () => {
  const env = environment(async () => {
    throw new Error("Unexpected mutation");
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42,
    photos: [{ id: 4, name: "last.png" }], wants: [{ id: 7, want_type: "ANY", keywords: null, target_category: null, target_lot: null }] };

  const api = env.load("@/src/entities/lot/api/lot-api");
  await assert.rejects(api.deleteLotAttachment(lot, "photo", 4), (error) => error.status === 409);
  await assert.rejects(api.deleteLotAttachment(lot, "want", 7), (error) => error.status === 409);
});

test("restoring an old edit draft keeps saved wishes and preserves draft text", () => {
  const env = environment();
  const form = env.load("@/src/_pages/lot/model/form");
  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], wants: [{ id: 7, want_type: "ANY", keywords: null, target_category: null, target_lot: null }] };
  const draft = { ...form.initialValues(null, "Москва"), title: "Название из черновика", wantTypes: ["KEYWORDS"], keywords: ["Самокат"] };
  const restored = form.restoreLotDraft(draft, lot);
  assert.equal(restored.title, draft.title);
  assert.ok(restored.wantTypes.includes("ANY"));
  assert.ok(restored.wantTypes.includes("KEYWORDS"));
  assert.equal(restored.keywords[0], "Самокат");
  assert.equal(form.restoreLotDraft(draft, null), draft);
});

test("restored fixture actions persist locally and never mutate matching server ids", async () => {
  const env = environment(async () => {
    throw new Error("Unexpected server mutation");
  });

  const fixtures = env.load("@/src/entities/lot/model/fixtures");
  const [lot] = fixtures.initializeFixtureLots(1, "User", "Москва");
  const api = env.load("@/src/entities/lot/api/lot-api");
  assert.equal(fixtures.getLotPath(lot), `/lots/demo-${lot.id}`);
  assert.equal(fixtures.getLotPath({ ...lot, source: "server" }), `/lots/${lot.id}`);
  const notifications = env.load("@/src/features/notifications/model/notifications");
  const event = { id: "republished", type: "LOT_REPUBLISHED", createdAt: new Date().toISOString(), lotId: lot.id, lotPath: fixtures.getLotPath(lot) };
  assert.equal(notifications.isNotificationEvent(event), true);
  assert.equal(notifications.notificationHref(event), fixtures.getLotPath(lot));
  assert.equal(notifications.isNotificationEvent({ ...event, lotPath: "https://example.com" }), false);
  const archived = fixtures.initializeFixtureLots(1, "User", "Москва").find((item) => item.status === "ARCHIVED");
  const republishedArchive = await api.republishLot(archived);
  assert.equal(republishedArchive.status, "ACTIVE");
  assert.equal(fixtures.getFixtureLot(archived.id).status, "ACTIVE");
  const republished = lot;
  assert.equal(republished.status, "ACTIVE");
  const body = { title: "Изменённое название", description: lot.description, category_id: lot.category.id,
    region: lot.region, type: lot.type, delivery_method: lot.delivery_method, estimated_cost: lot.estimated_cost };

  const saved = await api.updateLot(republished, body, lot.wants, [], undefined, lot.photos.slice(0, 1));
  assert.equal(saved.status, "MODERATION");
  assert.equal(fixtures.getFixtureLot(lot.id).title, body.title);
  assert.equal(fixtures.getFixtureLot(lot.id).photos.length, 1);
  await api.deleteLot(saved);
  assert.equal(fixtures.getFixtureLot(lot.id).status, "DELETED");
  assert.equal(fixtures.initializeFixtureLots(1, "User", "Москва")[0].status, "DELETED");
});

test("creating a new lot still uses the real POST and preserves request failures", async () => {
  let fail = false;
  const env = environment(async (url, options) => {
    assert.ok(url.endsWith("/lots"));
    assert.equal(options.method, "POST");
    assert.equal(options.body, body);
    assert.equal(options.headers.has("Content-Type"), false);

    return fail
      ? Response.json({ error: { message: "Не удалось сохранить объявление" } }, { status: 500 })
      : Response.json({ data: lot }, { status: 201 });
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  const body = new FormData();
  body.set("title", lot.title);
  const api = env.load("@/src/entities/lot/api/lot-api");
  assert.equal((await api.createLot(body)).source, "server");
  fail = true;
  await assert.rejects(api.createLot(body), (error) => error.status === 500 && error.message === "Не удалось сохранить объявление");
});

test("expired access is renewed before creating a lot and no expired POST is sent", async () => {
  const expired = `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 10 })).toString("base64url")}.s`;
  const fresh = `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url")}.s`;
  const calls = [];
  const body = new FormData();
  body.set("title", "Камера");
  const env = environment(async (url, options) => {
    const pathname = new URL(url).pathname;
    calls.push(pathname);
    if (pathname.endsWith("/auth/token")) return Response.json({ data: { accessToken: fresh } });

    if (pathname.endsWith("/auth/refresh")) return Response.json({ data: { accessToken: fresh, refreshToken: "rotated" } });

    assert.ok(pathname.endsWith("/lots"));
    assert.equal(options.method, "POST");
    assert.equal(options.body, body);
    assert.equal(options.headers.get("Authorization"), `Bearer ${fresh}`);
    assert.equal(options.headers.has("Content-Type"), false);

    return Response.json({ data: lot }, { status: 201 });
  });

  const lot = { ...env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0], id: 42 };
  env.load("@/src/entities/session/model/session").writeSession({ ...session, accessToken: expired });
  assert.equal((await env.load("@/src/entities/lot/api/lot-api").createLot(body)).id, 42);
  assert.deepEqual(calls, ["/api/v1/auth/token", "/api/v1/auth/refresh", "/api/v1/lots"]);
});

test("failed proactive renewal prevents a mutation and clears only the expired session", async () => {
  const expired = `h.${Buffer.from(JSON.stringify({ exp: 1 })).toString("base64url")}.s`;
  let requests = 0;
  const env = environment(async (url) => {
    requests++;
    assert.ok(url.endsWith("/auth/token"));

    return Response.json({ data: { accessToken: null } });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession({ ...session, accessToken: expired });
  await assert.rejects(env.load("@/src/shared/api/client").apiRequest("/lots", {
    method: "POST", authenticated: true, body: new FormData(),
  }), (error) => error.status === 401);
  assert.equal(requests, 1);
  assert.equal(model.readSession(), null);
});

test("parallel requests with nearly expired access share renewal before sending", async () => {
  const expiring = `h.${Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 2 })).toString("base64url")}.s`;
  let renewals = 0;
  let requests = 0;
  const env = environment(async (url, options) => {
    if (url.endsWith("/auth/token")) {
      renewals++;

      return Response.json({ data: { accessToken: "new-access" } });
    }

    if (url.endsWith("/auth/refresh")) return Response.json({ data: { accessToken: "rotated-access", refreshToken: "rotated" } });

    requests++;
    assert.equal(options.headers.get("Authorization"), "Bearer rotated-access");

    return Response.json({ data: true });
  });

  env.load("@/src/entities/session/model/session").writeSession({ ...session, accessToken: expiring });
  const { apiRequest } = env.load("@/src/shared/api/client");
  await Promise.all([apiRequest("/first", { authenticated: true }), apiRequest("/second", { authenticated: true })]);
  assert.equal(renewals, 1);
  assert.equal(requests, 2);
});

test("proactive renewal does not send a mutation after logout while renewal is pending", async () => {
  const expired = `h.${Buffer.from(JSON.stringify({ exp: 1 })).toString("base64url")}.s`;
  let release;
  const env = environment(async (url) => {
    assert.ok(url.endsWith("/auth/token"));

    return new Promise((resolve) => {
      release = () => resolve(Response.json({ data: { accessToken: "new-access" } }));
    });
  });

  const model = env.load("@/src/entities/session/model/session");
  model.writeSession({ ...session, accessToken: expired });
  const request = env.load("@/src/shared/api/client").apiRequest("/lots", { method: "POST", authenticated: true });
  while (!release) await new Promise((resolve) => setImmediate(resolve));

  model.clearSession();
  release();
  await assert.rejects(request, (error) => error.status === 401);
  assert.equal(model.readSession(), null);
});

test("public requests do not renew expired access and mutation 500 is never retried", async () => {
  const expired = `h.${Buffer.from(JSON.stringify({ exp: 1 })).toString("base64url")}.s`;
  const calls = [];
  const env = environment(async (url, options) => {
    calls.push(new URL(url).pathname);
    assert.equal(options.headers.has("Authorization"), false);

    return Response.json({ data: [] });
  });

  env.load("@/src/entities/session/model/session").writeSession({ ...session, accessToken: expired });
  await env.load("@/src/shared/api/client").apiRequest("/lots");
  assert.deepEqual(calls, ["/api/v1/lots"]);
  let mutations = 0;
  const failed = environment(async () => {
    mutations++;

    return Response.json({ error: { code: "UNKNOWN_EXCEPTION" } }, { status: 500 });
  });

  await assert.rejects(failed.load("@/src/shared/api/client").apiRequest("/lots", { method: "POST", authenticated: true }), (error) => error.status === 500);
  assert.equal(mutations, 1);
});

test("offer archive includes only terminal statuses without exposing server display values", async () => {
  let requests = 0;
  const env = environment(async (url) => {
    requests++;
    const params = new URL(url).searchParams;
    assert.equal(params.get("status"), "COMPLETED|CANCELLED|REJECTED");
    assert.equal(params.has("direction"), false);
    assert.equal(params.get("page"), "1");
    assert.equal(params.get("per_page"), "6");

    return Response.json({
      data: { content: [offerResponse("COMPLETED")], number: 0, size: 6, totalElements: 7 },
    });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const api = env.load("@/src/entities/offer");
  const page = await api.getOfferPage({ statuses: api.archiveOfferStatuses }, 1);
  assert.equal(page.hasMore, true);
  assert.equal(requests, 1);
  assert.equal(await api.getOfferPage({ statuses: api.archiveOfferStatuses }, 1), page);
  const offer = page.offers[0];
  assert.equal(offer.hasMessage, true);
  assert.equal(api.offerDirection(offer, 1), "OUTGOING");
  assert.equal(api.offerDirection(offer, 2), "INCOMING");
  assert.equal(api.offerDirection(offer, 3), null);
  assert.equal(api.offerPath(offer.id, offer.status), "/offers/42/success");
  assert.equal(api.offerPath(offer.id, "REJECTED"), "/offers/42/closed");
  assert.equal(api.offerPath(offer.id, "SENT"), "/offers/42");
  assert.doesNotMatch(JSON.stringify(api.previewOffer(offer, 1)), /private display value/);
});

test("offer mutations send actual selected identifiers and preserve server failures", async () => {
  const requests = [];
  const env = environment(async (url, options) => {
    const path = new URL(url).pathname;
    requests.push({ path, body: options.body ? JSON.parse(options.body) : null });
    assert.equal(options.method, "POST");
    assert.equal(options.headers.get("Authorization"), "Bearer access");
    if (path.endsWith("/reject")) {
      return Response.json({ error: { message: "Предложение уже обработано" } }, { status: 409 });
    }

    if (path.endsWith("/reviews")) return Response.json({ data: { id: 73, offerId: 42 } });

    return Response.json({ data: offerResponse(path.endsWith("/cancel") ? "CANCELLED" : "SENT") });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const api = env.load("@/src/entities/offer");
  assert.equal((await api.createOffer(27, [13, 15], "Сообщение")).id, 42);
  await assert.rejects(api.changeOffer(42, "reject"), { status: 409, message: "Предложение уже обработано" });
  assert.equal((await api.changeOffer(42, "cancel")).status, "CANCELLED");
  await api.submitOfferReview(42, 4, "Спасибо");
  assert.deepEqual(requests, [
    { path: "/api/v1/offers", body: { target_lot_id: 27, offer_lot_ids: [13, 15], message: "Сообщение" } },
    { path: "/api/v1/offers/42/reject", body: null },
    { path: "/api/v1/offers/42/cancel", body: null },
    { path: "/api/v1/reviews", body: { offerId: 42, rating: 4, text: "Спасибо" } },
  ]);
});

function offerResponse(status) {
  return {
    id: 42,
    status,
    initiator: { id: 1, name: "private display value" },
    recipient: { id: 2, name: "private display value" },
    target_lot: { id: 27, title: "private display value" },
    offer_lots: [{ id: 13, title: "private display value" }, { id: 15, title: "private display value" }],
    message: "private display value",
  };
}

test("local offers provide a full exchange flow without network requests", async () => {
  const network = () => assert.fail("Local offers must never access the network");
  const env = environment(network);
  const local = env.load("@/src/entities/offer");
  const viewerId = 10;
  const incoming = { statuses: local.pendingOfferStatuses, direction: "INCOMING" };
  const page = await local.getLocalOfferPage(viewerId, incoming, 1);
  assert.equal(page.offers.length, 6);
  assert.equal(page.hasMore, true);
  assert.equal((await local.getLocalOfferPage(viewerId, incoming, 2)).offers.length, 2);

  const first = page.offers[0];
  const localLinks = local.offerReferenceLinks(first, viewerId);
  assert.equal(localLinks.partner, `/users/${first.initiatorId}`);
  assert.equal(localLinks.lot(String(first.targetLotId)), `/lots/${first.targetLotId}`);
  assert.equal((await local.getLocalOffer(viewerId, first.id)).status, "VIEWED");
  await assert.rejects(local.changeLocalOffer(viewerId, first.id, "cancel"), { status: 409 });
  assert.equal((await local.changeLocalOffer(viewerId, first.id, "reject")).status, "REJECTED");

  const created = await local.createLocalOffer(viewerId, 41, 42, [43, 44], "Мой комментарий");
  const path = local.localOfferPath(created.id, created.status);
  const linked = local.offerReferenceLinks(created, viewerId);
  assert.equal(linked.partner, "/users/41");
  assert.equal(linked.lot(String(created.targetLotId)), "/lots/42");
  assert.equal(local.readLocalOfferId(path.split("/").at(-1)), created.id);
  assert.equal(local.readLocalOfferId(String(created.id)), null);
  assert.equal((await local.getLocalOffer(viewerId, created.id)).message, "Мой комментарий");
  assert.equal((await local.changeLocalOffer(viewerId, created.id, "cancel")).status, "CANCELLED");
  await assert.rejects(local.getLocalOffer(20, created.id), { status: 404 });

  const archived = await local.getLocalOfferPage(viewerId, { statuses: local.archiveOfferStatuses }, 1);
  assert.ok(archived.offers.length > 0 && archived.offers.every((offer) => ["COMPLETED", "REJECTED", "CANCELLED"].includes(offer.status)));

  const accepted = await local.getLocalOfferPage(viewerId, { statuses: local.acceptedOfferStatuses }, 1);
  const waiting = accepted.offers.find((offer) => offer.status === "HALF_COMPLETED");
  const open = accepted.offers.find((offer) => offer.status === "ACCEPTED");
  assert.equal((await local.changeLocalOffer(viewerId, open.id, "complete")).status, "HALF_COMPLETED");
  assert.equal((await local.changeLocalOffer(viewerId, open.id, "fail")).status, "CANCELLED");

  const finished = await local.changeLocalOffer(viewerId, waiting.id, "complete");
  assert.equal(finished.status, "COMPLETED");
  await local.submitLocalOfferReview(viewerId, finished.id, 4, "Спасибо");
  await assert.rejects(local.submitLocalOfferReview(viewerId, finished.id, 5, ""), { status: 409 });

  const reload = environment(network);
  for (const [key, value] of env.storage) reload.storage.set(key, value);

  const reopened = await reload.load("@/src/entities/offer").getLocalOffer(viewerId, finished.id);
  assert.deepEqual({ ...reopened.review }, { rating: 4, text: "Спасибо" });
  assert.equal(reopened.confirmedByViewer, true);
});

test("notification settings use authenticated reads and patch only the changed preference", async () => {
  const values = { newOffers: true, chatMessages: true, reviews: false, info: true };
  const env = environment(async (url, options) => {
    assert.equal(new URL(url).pathname, "/api/v1/notifications/settings");
    assert.equal(options.headers.get("Authorization"), "Bearer access");
    if (options.method === "PATCH") {
      const body = JSON.parse(options.body);
      assert.deepEqual(body, { chatMessages: false });
      Object.assign(values, body);
    }

    return Response.json({ data: values });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const api = env.load("@/src/features/notifications/api/notifications-api");

  assert.equal((await api.getNotificationSettings()).messages, true);
  assert.equal((await api.updateNotificationSetting("messages", false)).messages, false);
  assert.equal((await api.getNotificationSettings()).messages, false);
  assert.equal((await api.getNotificationSettings()).reviews, false);

  const failed = environment(async () => Response.json({ error: { message: "Настройка недоступна" } }, { status: 409 }));
  await assert.rejects(failed.load("@/src/features/notifications/api/notifications-api")
    .updateNotificationSetting("information", false), { status: 409, message: "Настройка недоступна" });
});

test("notification feed preserves server text, guards links and marks only server IDs", async () => {
  const requests = [];
  const env = environment(async (url, options) => {
    const path = new URL(url).pathname;
    requests.push({ path, data: options.body ? JSON.parse(options.body) : undefined });
    assert.equal(options.headers.get("Authorization"), "Bearer access");
    if (options.method === "POST") return new Response(null, { status: 204 });

    return Response.json({
      data: [{
        id: 8, type: "lot_rejected", title: "Текст сервера", text: "Причина", link: "//external.invalid",
        is_read: false, created_at: "2026-12-01T10:00:00Z",
      }],
      meta: { unread_count: 7 },
    });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  env.load("@/src/shared/config/data-sources").dataSources.reviews = "mock";
  const { getNotificationPage, readServerNotifications } = env.load("@/src/features/notifications/api/notifications-api");
  const { notificationText, notificationHref } = env.load("@/src/features/notifications/model/notifications");
  const page = await getNotificationPage(1);
  assert.equal(page.unreadCount, 7);
  assert.equal(page.hasMore, false);
  assert.equal(page.items[0].type, "LOT_REJECTED");
  assert.equal(notificationText(page.items[0]).title, "Текст сервера");
  assert.equal(notificationHref(page.items[0]), "/profile");
  assert.equal(notificationHref({ ...page.items[0], href: "/profile?section=reviews#review-8" }), "/profile?section=reviews#review-8");
  assert.equal(notificationHref({ ...page.items[0], href: "/chats/5#message-12" }), "/chats?chat=5&message=12");
  await readServerNotifications(page.items[0].serverId);
  await readServerNotifications();
  assert.deepEqual(requests.map(({ data }) => data), [undefined, { notification_ids: [8] }, { all: true }]);
});

test("server notification types match the interface and distinguish important from informational events", async () => {
  const types = ["account_freeze", "moderator_alarm", "reject_lot_moderator", "new_offer", "offer_accepted", "offer_rejected", "new_message", "new_review", "account_unfreeze", "lot_archived", "approve_lot_moderator", "lot_republicated", "offer_completed", "offer_cancelled", "lot_updated"];
  const env = environment(async () => Response.json({
    data: types.map((type, index) => ({
      id: index + 1, type, priority: "info", title: "Событие",
      text: index === 0 ? "Ваш аккаунт заморожен. Причина: Проверка. Для разморозки обратитесь в поддержку." : "Текст уведомления",
      link: null, is_read: false, created_at: "2026-12-22T10:00:00Z",
    })),
    meta: { unread_count: types.length },
  }));

  env.load("@/src/entities/session/model/session").writeSession(session);
  const { getNotificationPage } = env.load("@/src/features/notifications/api/notifications-api");
  const { isServerNotificationImportant, notificationText, notificationHref } = env.load("@/src/features/notifications/model/notifications");
  const { items } = await getNotificationPage(1);
  assert.deepEqual(Array.from(items, ({ type }) => type), ["ACCOUNT_FROZEN", "MODERATOR_WARNING", "LOT_REJECTED", "NEW_OFFER", "OFFER_ACCEPTED", "OFFER_DECLINED", "CHAT_MESSAGE", "NEW_REVIEW", "ACCOUNT_UNFROZEN", "LOT_EXPIRING", "LOT_APPROVED", "LOT_REPUBLISHED", "EXCHANGE_COMPLETED", "EXCHANGE_CANCELLED", "LOT_UPDATED"]);
  assert.equal(notificationText(items[0]).text, "Ваш аккаунт заморожен. Причина: Проверка.");
  assert.equal(isServerNotificationImportant(items[0]), false);
  assert.equal(isServerNotificationImportant(items[1]), false);
  assert.equal(isServerNotificationImportant(items[2]), true);
  assert.equal(isServerNotificationImportant(items[6]), true);
  assert.equal(isServerNotificationImportant(items[8]), true);
  assert.equal(isServerNotificationImportant(items[12]), false);
  assert.equal(isServerNotificationImportant(items[13]), false);
  assert.equal(notificationHref(items[5]), "/offers");
  assert.equal(notificationHref(items[6]), "/chats");
  assert.equal(notificationHref(items[7]), "/profile?section=reviews");
});

test("offer source keeps mock and numeric routes separate and selects the corresponding feed", async () => {
  const local = environment(() => assert.fail("Mock offer must not request API"));
  local.load("@/src/shared/config/data-sources").dataSources.offers = "mock";
  const localApi = local.load("@/src/entities/offer/api/offer-source");
  assert.equal(localApi.readOfferRouteId("o-42"), 42);
  assert.equal(localApi.readOfferRouteId("42"), null);
  assert.equal(localApi.configuredOfferPath(42, "SENT"), "/offers/o-42");
  assert.ok((await localApi.loadOfferPage(1, { statuses: ["SENT"] }, 1)).offers.length);

  const server = environment(async (url, options) => {
    assert.equal(new URL(url).pathname, "/api/v1/offers");
    assert.equal(options.headers.get("Authorization"), "Bearer access");

    return Response.json({ data: { content: [offerResponse("SENT")], size: 6, number: 0, totalElements: 2 } });
  });

  server.load("@/src/shared/config/data-sources").dataSources.offers = "api";
  server.load("@/src/entities/session/model/session").writeSession(session);
  const api = server.load("@/src/entities/offer/api/offer-source");
  assert.equal(api.readOfferRouteId("o-42"), null);
  assert.equal(api.readOfferRouteId("42"), 42);
  assert.equal(api.configuredOfferPath(42, "SENT"), "/offers/42");
  const page = await api.loadOfferPage(1, { statuses: ["SENT"] }, 1);
  assert.equal(page.total, 2);
  assert.equal(page.offers[0].server.target.label, "private display value");
});

test("received reviews validate the recipient and expose server pagination", async () => {
  const review = { id: 21, authorId: 2, recipientId: 1, lotId: 9, rating: 5, text: null, createdAt: "2026-12-01T10:00:00Z" };
  const env = environment(async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, "/api/v1/users/1/reviews");
    assert.equal(parsed.searchParams.get("sort"), "date_desc");
    assert.equal(parsed.searchParams.get("per_page"), "10");
    assert.equal(options.headers.get("Authorization"), "Bearer access");
    const page = Number(parsed.searchParams.get("page"));

    return Response.json({ data: { content: [review], number: page - 1, size: 10, totalElements: 11 } });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const { getReceivedReviewPage } = env.load("@/src/entities/review");
  const first = await getReceivedReviewPage(1, 1);
  assert.equal(first.hasMore, true);
  assert.equal(first.items[0].authorId, 2);
  assert.equal(first.items[0].text, null);
  assert.equal((await getReceivedReviewPage(1, 2)).hasMore, false);
  review.recipientId = 3;
  await assert.rejects(getReceivedReviewPage(1, 2), { status: 502 });
});

test("review operations use the existing server contracts including comment author_id", async () => {
  const review = { id: 21, authorId: 1, recipientId: 2, lotId: 9, offerId: 42, rating: 5, text: "Спасибо", createdAt: "2026-12-01T10:00:00Z", lockedAt: "2026-12-02T10:00:00Z" };
  const calls = [];
  const env = environment(async (url, options) => {
    const path = new URL(url).pathname;
    calls.push([path, options.method]);
    if (path.endsWith("/comments")) {
      assert.deepEqual(JSON.parse(options.body), { text: "Спасибо за отзыв" });

      return Response.json({ data: { id: 22, author_id: 2, review_id: 21, text: "Спасибо за отзыв", createdAt: review.createdAt } });
    }

    if (options.method === "PATCH") {
      assert.deepEqual(JSON.parse(options.body), { rating: 4, text: "Обновлено" });

      return Response.json({ data: { ...review, rating: 4, text: "Обновлено" } });
    }

    return Response.json({ data: review });
  });

  env.load("@/src/entities/session/model/session").writeSession(session);
  const api = env.load("@/src/entities/review");
  assert.equal((await api.getReview(21)).offerId, 42);
  assert.equal((await api.updateReview(21, 4, "Обновлено")).rating, 4);
  assert.equal((await api.createReviewComment(21, "Спасибо за отзыв")).authorId, 2);
  await api.deleteReview(21);
  assert.deepEqual(calls.map(([path]) => path), ["/api/v1/reviews/21", "/api/v1/reviews/21", "/api/v1/reviews/21/comments", "/api/v1/reviews/21"]);
});

test("offer loads each active lot once and leaves unavailable lots without details", async () => {
  const calls = [];
  let targetStatus = "ACTIVE";
  const env = environment(async (url, options) => {
    const id = Number(new URL(url).pathname.split("/").at(-1));
    calls.push(id);
    assert.equal(options.cache, "no-store");
    if (id === 15) return Response.json({ error: { code: "LOT_FORBIDDEN" } }, { status: 403 });

    if (id === 16) return Response.json({ error: { code: "LOT_NOT_FOUND" } }, { status: 404 });

    return Response.json({ data: { ...fixture, id, status: id === 27 ? targetStatus : "ACTIVE" } });
  });

  const fixture = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0];
  const { loadActiveOfferLots } = env.load("@/src/_pages/offers/model/offer-lot");
  const offer = { targetLotId: 27, offeredLotIds: [13, 13, 15, 16], status: "SENT" };
  const initial = await loadActiveOfferLots(offer);
  assert.deepEqual([...initial.cards.keys()], [27, 13]);
  assert.equal(initial.cards.get(27).cost, fixture.estimated_cost);
  assert.equal(initial.error, undefined);
  assert.deepEqual(calls, [27, 13, 15, 16]);

  targetStatus = "DRAFT";
  const updated = await loadActiveOfferLots({ ...offer, status: "CANCELLED" });
  assert.deepEqual([...updated.cards.keys()], [13]);
  assert.deepEqual(calls, [27, 13, 15, 16, 27, 13, 15, 16]);

  for (const status of ["ACCEPTED", "HALF_COMPLETED", "COMPLETED"])
    assert.deepEqual([...(await loadActiveOfferLots({ ...offer, status })).cards.keys()], [27, 13]);

  assert.equal(calls.length, 20);
});

test("offer lot detail errors preserve the server message and other active cards", async () => {
  const env = environment(async (url) => {
    const id = Number(new URL(url).pathname.split("/").at(-1));
    if (id === 13) return Response.json({ error: { message: "Лот недоступен сейчас" } }, { status: 500 });

    return Response.json({ data: { ...fixture, id, status: "ACTIVE" } });
  });

  const fixture = env.load("@/src/entities/lot/model/fixtures").createDemoLots(1, "User", "Москва")[0];
  const { loadActiveOfferLots } = env.load("@/src/_pages/offers/model/offer-lot");
  const result = await loadActiveOfferLots({ targetLotId: 27, offeredLotIds: [13], status: "SENT" });
  assert.deepEqual([...result.cards.keys()], [27]);
  assert.equal(result.error.message, "Лот недоступен сейчас");
});

test("chat states guard archive, confirmation, and resuming a failed exchange", () => {
  const { load } = environment();
  const { initialChats } = load("@/src/entities/chat/model/fixtures");
  const { canPropose, describeChat, unreadCount } = load("@/src/entities/chat/model/status");
  const find = (id) => initialChats.find((chat) => chat.id === id);
  const statuses = initialChats.map((chat) => describeChat(chat).label);

  assert.equal(new Set(statuses).size, initialChats.length);
  assert.equal(canPropose(find("zenbook")), true);
  assert.equal(unreadCount(find("zenbook")), 1);
  assert.equal(canPropose(find("reading-chair")), false);
  assert.equal(canPropose(find("sony")), false);
  assert.equal(describeChat(find("desk-lamp")).archived, true);
  assert.equal(describeChat(find("exchange-completed")).archived, true);
  assert.equal(describeChat(find("travel-kit")).actions.join(","), "confirm,fail");

  const waiting = find("mid-century");
  assert.equal(describeChat({ ...waiting, offer: { ...waiting.offer, selfConfirmed: true } }).label, "Ожидаем собеседника");
  assert.equal(describeChat(find("fujifilm")).actions.join(","), "accept,reject");

  for (const id of ["camera-cancelled", "chair-rejected"]) {
    const chat = find(id);
    assert.equal(describeChat(chat).actions.join(","), "resume");
    assert.equal(describeChat(chat).archived, true);
    assert.equal(describeChat({ ...chat, resumed: true }).archived, false);
    assert.equal(canPropose({ ...chat, resumed: true }), true);
  }
});

test("complaint source switches API requests without forwarding local targets or losing attachments", async () => {
  const calls = [];
  const env = environment(async (url, options) => {
    calls.push({ path: new URL(url).pathname, body: JSON.parse(options.body) });

    return Response.json({ data: { id: 21, status: "PENDING" } });
  });

  const { dataSources } = env.load("@/src/shared/config/data-sources");
  assert.equal(dataSources.complaints, "mock");
  assert.equal(env.load("@/src/entities/complaint/api/complaint-api").listComplaints,
    env.load("@/src/entities/complaint/api/local-complaint-api").listComplaints);
  dataSources.complaints = "api";
  env.storage.set("exchange.auth.session", JSON.stringify(session));
  const { submitComplaint } = env.load("@/src/entities/complaint/api/complaint-api");
  const input = {
    target: { type: "LOT", id: "14", label: "Лот", subject: { id: "2", name: "Владелец" } },
    reporter: { id: "1", name: "Автор" },
    reason: "OTHER", comment: "Нарушение правил", photos: [],
  };

  await submitComplaint(input);
  assert.deepEqual(calls, [{
    path: "/api/v1/complaints",
    body: {
      target_type: "LOT", target_lot_id: 14, target_user_id: null, target_message_id: null,
      reason: "OTHER", custom_reason: "Нарушение правил", comment: "Нарушение правил", attachment_urls: [],
    },
  }]);
  await assert.rejects(submitComplaint({ ...input, target: { ...input.target, id: "chat-laptop" } }),
    /Объект недоступен/);
  await assert.rejects(submitComplaint({ ...input, photos: [{ id: "photo", name: "photo.png", source: new Blob(["image"], { type: "image/png" }) }] }),
    /Не удалось прикрепить фотографии/);
  assert.equal(calls.length, 1);
});

test("server complaint queue reads current pages for all target types and sends moderator decisions with actual target IDs", async () => {
  const calls = [];
  const author = { id: 1, name: "Заявитель" };
  const owner = { id: 2, name: "Владелец" };
  const row = {
    id: 21, author, targetType: "LOT", targetLot: { id: 14, title: "Лот", owner },
    reason: "SPAM", comment: "", status: "PENDING", createdAt: "2026-12-19T10:00:00Z", attachments: [],
  };

  const env = environment(async (url, options) => {
    const address = new URL(url);
    calls.push({ path: address.pathname, query: address.search, body: options.body ? JSON.parse(options.body) : undefined });
    if (options.method === "POST") return new Response(null, { status: 204 });

    const page = Number(address.searchParams.get("page"));

    return Response.json({
      meta: { page, perPage: 100, total: 102 },
      complaints: page === 1 ? Array.from({ length: 100 }, (_, index) => ({ ...row, id: row.id + index })) : [
        { ...row, id: 121, targetType: "USER", targetUser: owner },
        { ...row, id: 122, targetType: "MESSAGE", targetMessage: {
          id: 77, author: owner, text: "Сообщение", createdAt: row.createdAt,
          chat: { id: 10, lot: row.targetLot },
        } },
      ],
    });
  });

  env.load("@/src/shared/config/data-sources").dataSources.complaints = "api";
  env.storage.set("exchange.auth.session", JSON.stringify(session));
  const api = env.load("@/src/entities/complaint/api/complaint-api");
  const complaints = await api.listComplaints();
  assert.equal(complaints.length, 102);
  assert.equal(complaints[0].target.href, "/lots/14");
  assert.equal(complaints.find((complaint) => complaint.id === "121").target.href, "/users/2");
  const message = complaints.find((complaint) => complaint.id === "122").target;
  assert.equal(message.id, "77");
  assert.equal(message.subject.id, "2");
  assert.equal(message.label, "Сообщение");
  assert.equal(message.detail, "Лот");
  assert.equal(message.messageAt, Date.parse(row.createdAt));
  await api.resolveComplaint(complaints[0], {
    moderator: author, status: "ACCEPTED", at: Date.now(), note: "Причина",
    actions: ["HIDE_LOT", "WARN_USER"],
  });
  assert.deepEqual(calls[2], {
    path: "/api/v1/moderation/complaints/21/process", query: "",
    body: {
      action: "ACCEPT", moderator_comment: "Причина",
      actions: [{ type: "HIDE_LOT", lot_id: 14, user_id: null }, { type: "WARN_USER", lot_id: null, user_id: 2 }],
    },
  });
  assert.equal(calls[0].query, "?page=1&per_page=100");
  assert.equal(calls[1].query, "?page=2&per_page=100");

  const broken = environment(async () => new Response("{invalid", { status: 200 }));
  broken.load("@/src/shared/config/data-sources").dataSources.complaints = "api";
  await assert.rejects(broken.load("@/src/entities/complaint/api/complaint-api").listComplaints(), /Не удалось загрузить жалобы/);
});

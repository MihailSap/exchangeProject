import concurrent.futures
import json
import os
import struct
import subprocess
import time
import urllib.error
import urllib.request
import uuid
import zlib

BASE = os.environ.get("EXCHANGE_TEST_API", "http://127.0.0.1:18089/api/v1")
DATABASE = os.environ.get("EXCHANGE_TEST_DATABASE_CONTAINER", "exchange-plan-pg-20261223")
DB_USER = os.environ.get("EXCHANGE_TEST_DATABASE_USER", "exchange_test")
DB_NAME = os.environ.get("EXCHANGE_TEST_DATABASE_NAME", "exchange_test")
RUN = uuid.uuid4().hex[:8]
PASSWORD = "IntegrationTest123!"


def sql(statement):
    return subprocess.check_output(["docker", "exec", DATABASE, "psql", "-U", DB_USER, "-d", DB_NAME, "-At", "-c", statement], text=True).strip()


def request(method, route, actor=None, body=None, raw=None, content_type=None):
    headers = {"Authorization": "Bearer " + actor["token"]} if actor else {}
    if body is not None:
        raw = json.dumps(body).encode()
        content_type = "application/json"
    if content_type:
        headers["Content-Type"] = content_type
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE + route, data=raw, headers=headers, method=method), timeout=15) as result:
            status, data = result.status, result.read()
    except urllib.error.HTTPError as error:
        status, data = error.code, error.read()
    try:
        payload = json.loads(data) if data else None
    except (ValueError, UnicodeDecodeError):
        payload = data
    return status, payload


def expect(result, *statuses):
    status, payload = result
    assert status in statuses, (status, payload, statuses)
    return payload.get("data", payload) if isinstance(payload, dict) else payload


def png():
    def chunk(name, content):
        return struct.pack(">I", len(content)) + name + content + struct.pack(">I", zlib.crc32(name + content) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00")) + chunk(b"IEND", b"")


def multipart(method, route, actor, fields):
    boundary = uuid.uuid4().hex
    data = b""
    for key, value in fields:
        data += f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"'.encode()
        if isinstance(value, bytes):
            data += b'; filename="image.png"\r\nContent-Type: image/png\r\n\r\n' + value + b"\r\n"
        elif isinstance(value, dict):
            data += b"\r\nContent-Type: application/json\r\n\r\n" + json.dumps(value).encode() + b"\r\n"
        else:
            data += b"\r\n\r\n" + str(value).encode() + b"\r\n"
    data += f"--{boundary}--\r\n".encode()
    return request(method, route, actor, raw=data, content_type=f"multipart/form-data; boundary={boundary}")


def login(email):
    data = expect(request("POST", "/auth/login", body={"email": email, "password": PASSWORD}), 200)
    return {"id": data["user"]["id"], "email": email, "token": data["access_token"]["body"]}


def account(name, admin=False):
    email = f"integration-{name}-{RUN}@example.test"
    expect(request("POST", "/auth/register", body={"name": name, "email": email, "password": PASSWORD}), 201)
    actor = login(email)
    expect(multipart("POST", "/lots/drafts", actor, [("title", "Черновик")]), 403)
    token = sql(f"select email_confirmation_token from users where id={actor['id']}")
    assert token
    expect(request("POST", "/auth/confirm-email", body={"token": token}), 200)
    if admin:
        sql(f"update users set role='1' where id={actor['id']}")
    return login(email)


def auth_and_profile():
    actor = account("Profile")
    credentials = expect(request("POST", "/auth/login", body={"email": actor["email"], "password": PASSWORD}), 200)
    refresh = credentials["refresh_token"]["body"]
    access = expect(request("POST", "/auth/token", body={"refreshToken": refresh}), 200)["accessToken"]
    actor["token"] = access
    rotated = expect(request("POST", "/auth/refresh", actor, {"refreshToken": refresh}), 200)
    actor["token"] = rotated["accessToken"]
    expect(request("POST", "/auth/logout", actor, {"refreshToken": rotated["refreshToken"]}), 200)
    expect(request("POST", "/auth/token", body={"refreshToken": rotated["refreshToken"]}), 401)
    expect(request("POST", "/auth/forgot-password", body={"email": actor["email"]}), 200)
    reset = sql(f"select password_reset_token from users where id={actor['id']}")
    assert reset
    password = PASSWORD + "2"
    expect(request("POST", "/auth/reset-password", body={"token": reset, "password": password}), 200)
    expect(request("POST", "/auth/login", body={"email": actor["email"], "password": PASSWORD}), 400, 401)
    result = expect(request("POST", "/auth/login", body={"email": actor["email"], "password": password}), 200)
    actor["token"] = result["access_token"]["body"]
    profile = expect(multipart("PATCH", "/users/me", actor, [("name", "Updated Profile"), ("region", "Москва"), ("contacts", "example"), ("avatar", png())]), 200)
    assert profile["name"] == "Updated Profile" and profile["region"] == "Москва" and profile["contacts"] == "example"
    expect(request("GET", "/files/image/" + profile["avatar_url"]), 200)
    expect(multipart("PATCH", "/users/me", actor, [("avatar", b"invalid")]), 400)
    assert expect(request("GET", "/users/me", actor), 200)["avatar_url"] == profile["avatar_url"]
    deleted = expect(request("DELETE", "/users/me/avatar", actor), 200)
    assert deleted.get("avatar_url") is None
    assert "email" not in expect(request("GET", f"/users/{actor['id']}"), 200)
    print("Обновление токенов, выход, восстановление пароля, профиль и аватар: OK", flush=True)


def approve(lot, admin):
    expect(request("POST", f"/moderation/lots/{lot['id']}/approve", admin, {"revision": lot["revision"]}), 200)
    return lot["id"]


def make_lot(actor, admin, category, title):
    return expect(multipart("POST", "/lots", actor, [("title", title), ("description", "Достаточное описание"), ("category_id", category), ("region", "Москва"), ("type", "PRODUCT"), ("delivery_method", "BOTH"), ("estimated_cost", 1000), ("photos", png()), ("wants[0].wantType", "ANY")]), 201)


def photo_replacement():
    owner, admin = account("PhotoOwner"), account("PhotoAdmin", True)
    category = expect(request("POST", "/categories", admin, {"name": "Photo " + RUN, "slug": "photo-" + RUN, "isActive": True}), 200, 201)["id"]
    fields = [("title", "Фото для замены"), ("description", "Достаточное описание"), ("categoryId", category), ("region", "Москва"), ("type", "PRODUCT"), ("deliveryMethod", "BOTH"), ("estimatedCost", 1000), ("wants[0].wantType", "ANY")]
    draft = expect(multipart("POST", "/lots/drafts", owner, [*fields, ("photos", png()), ("photoOrder", 0)]), 200)
    old_photo = draft["photos"][0]
    draft = expect(multipart("PATCH", f"/lots/drafts/{draft['id']}", owner, [*fields, ("revision", draft["revision"])]), 200)
    assert draft["status"] == "DRAFT" and not draft["photos"]
    expect(request("POST", f"/lots/drafts/{draft['id']}/submit", owner, {"revision": draft["revision"]}), 400)
    draft = expect(multipart("PATCH", f"/lots/drafts/{draft['id']}", owner, [*fields, ("revision", draft["revision"]), ("photos", png()), ("photoOrder", 0)]), 200)
    assert draft["photos"][0]["id"] != old_photo["id"]
    lot = expect(request("POST", f"/lots/drafts/{draft['id']}/submit", owner, {"revision": draft["revision"]}), 200)
    approve(lot, admin)
    photo = lot["photos"][0]
    expect(multipart("PATCH", f"/lots/{lot['id']}", owner, [("removedPhotoIds[0]", photo["id"])]), 400)
    expect(multipart("PATCH", f"/lots/{lot['id']}", owner, [("removedPhotoIds[0]", old_photo["id"]), ("photos", png())]), 400)
    assert expect(request("GET", f"/lots/{lot['id']}", owner), 200)["photos"] == lot["photos"]
    updated = expect(multipart("PATCH", f"/lots/{lot['id']}", owner, [("removedPhotoIds[0]", photo["id"]), ("photos", png()), ("title", "Новое название")]), 200)
    assert updated["status"] == "MODERATION" and updated["title"] == "Новое название"
    assert len(updated["photos"]) == 1 and updated["photos"][0]["id"] != photo["id"]
    expect(request("GET", "/files/image/" + updated["photos"][0]["name"], owner), 200)
    print("Замена последнего фото, пустой черновик, проверка чужого ID и защита публикации: OK", flush=True)


def rollback_files():
    from pathlib import Path

    uploads = Path(os.environ["EXCHANGE_TEST_UPLOAD_DIR"])
    user = account("Rollback")
    admin = account("RollbackAdmin", True)
    category = expect(request("POST", "/categories", admin, {"name": "Rollback " + RUN, "slug": "rollback-" + RUN, "isActive": True}), 200, 201)["id"]
    profile = expect(multipart("PATCH", "/users/me", user, [("avatar", png())]), 200)
    lot = make_lot(user, admin, category, "Проверка отката")
    second = expect(multipart("PATCH", f"/lots/{lot['id']}", user, [("photos", png())]), 200)
    first_photo = second["photos"][0]
    avatar = profile["avatar_url"]
    files = set(uploads.iterdir())
    function = "integration_reject_" + RUN
    sql(f"create function {function}() returns trigger language plpgsql as $$ begin raise exception 'Integration rollback' using errcode='23514'; end $$; "
        f"create trigger {function} before update on users for each row when (old.id={user['id']}) execute function {function}(); "
        f"create trigger {function} before insert or delete on lot_photo for each row execute function {function}()")
    try:
        expect(multipart("PATCH", "/users/me", user, [("avatar", png())]), 409)
        expect(request("DELETE", "/users/me/avatar", user), 409)
        expect(multipart("PATCH", f"/lots/{lot['id']}", user, [("photos", png())]), 409)
        expect(request("DELETE", f"/lots/{lot['id']}/photo/{first_photo['id']}", user), 409)
        assert set(uploads.iterdir()) == files
        assert expect(request("GET", "/users/me", user), 200)["avatar_url"] == avatar
        expect(request("GET", "/files/image/" + avatar), 200)
        expect(request("GET", "/files/image/" + first_photo["name"], user), 200)
        assert len(expect(request("GET", f"/lots/{lot['id']}", user), 200)["photos"]) == 2
    finally:
        sql(f"drop trigger if exists {function} on users; drop trigger if exists {function} on lot_photo; drop function if exists {function}()")
    print("Принудительный отказ БД после загрузки и удаления фото/аватара: OK", flush=True)


def timed_lifecycle():
    owner, admin = account("TimedOwner"), account("TimedAdmin", True)
    category = expect(request("POST", "/categories", admin, {"name": "Timed " + RUN, "slug": "timed-" + RUN, "isActive": True}), 200, 201)["id"]
    title = "Timed-" + RUN
    lot_id = approve(make_lot(owner, admin, category, title), admin)
    decision = expect(request("GET", f"/moderation/decisions?q={title}", admin), 200)
    assert decision["totalElements"] == 1
    sql(f"update moderation_decisions set created_at=now()-interval '91 days' where id={decision['content'][0]['id']}")
    assert expect(request("GET", f"/moderation/decisions?q={title}", admin), 200)["totalElements"] == 0
    notification = sql(f"select id from notifications where user_id={owner['id']} and type='APPROVE_LOT_MODERATOR'")
    assert notification
    sql(f"update notifications set expires_at=now()-interval '1 minute' where id={notification}; update lots set expires_at=now()+interval '2 days' where id={lot_id}")
    assert not expect(request("GET", "/notifications", owner), 200)
    deadline = time.monotonic() + 75
    while time.monotonic() < deadline:
        removed = sql(f"select count(*) from notifications where id={notification}") == "0"
        reminder = sql(f"select count(*) from notifications where user_id={owner['id']} and type='LOT_ARCHIVED'") == "1"
        if removed and reminder:
            break
        time.sleep(2)
    else:
        raise AssertionError("Напоминание или очистка ленты не выполнены")
    assert expect(request("GET", f"/lots/{lot_id}", owner), 200)["status"] == "ACTIVE"
    print("Напоминание за три дня, истечение уведомления, 90-дневный фильтр аудита: OK", flush=True)


def run():
    auth_and_profile()
    photo_replacement()
    if os.environ.get("EXCHANGE_TEST_UPLOAD_DIR"):
        rollback_files()
    a, b, outsider, moderator = account("Alpha"), account("Beta"), account("Outsider"), account("Moderator", True)
    category = expect(request("POST", "/categories", moderator, {"name": "Integration " + RUN, "slug": "integration-" + RUN, "isActive": True}), 200, 201)["id"]
    draft = expect(multipart("POST", "/lots/drafts", a, [("title", "Черновик"), ("draftKey", RUN)]), 200)
    repeat = expect(multipart("POST", "/lots/drafts", a, [("title", "Черновик"), ("draftKey", RUN)]), 200)
    assert repeat["id"] == draft["id"]
    expect(request("GET", f"/lots/{draft['id']}", outsider), 403)
    expect(request("POST", f"/lots/drafts/{draft['id']}/submit", a, {"revision": draft["revision"]}), 400)
    draft = expect(multipart("PATCH", f"/lots/drafts/{draft['id']}", a, [("revision", draft["revision"]), ("title", "Черновик готов"), ("description", "Достаточное описание"), ("categoryId", category), ("region", "Москва"), ("type", "PRODUCT"), ("deliveryMethod", "BOTH"), ("estimatedCost", 1000), ("photos", png()), ("photoOrder", 0), ("wants[0].wantType", "ANY")]), 200)
    expect(request("GET", "/files/image/" + draft["photos"][0]["name"], outsider), 403)
    draft = expect(request("POST", f"/lots/drafts/{draft['id']}/submit", a, {"revision": draft["revision"]}), 200)
    expect(request("POST", f"/moderation/lots/{draft['id']}/approve", moderator, {"revision": draft["revision"] - 1}), 409)
    own = approve(draft, moderator)
    own2 = approve(make_lot(a, moderator, category, "Другой лот"), moderator)
    target = approve(make_lot(b, moderator, category, "Целевой лот"), moderator)
    print("Регистрация, черновик, приватность, ревизия модерации: OK", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        chat_future = pool.submit(request, "POST", "/chats", a, {"lot_id": target, "message": "Первый вопрос"})
        offer_future = pool.submit(request, "POST", "/offers", a, {"target_lot_id": target, "offer_lot_ids": [own]})
        chat = expect(chat_future.result(), 200)
        offer = expect(offer_future.result(), 201)
    assert offer["chat_id"] == chat["id"]
    other = expect(request("POST", "/offers", a, {"target_lot_id": target, "offer_lot_ids": [own2], "message": "Другое предложение"}), 201)
    assert other["chat_id"] == chat["id"]
    assert sql(f"select count(*) from chats where lot_id={target}") == "1"
    assert sql(f"select count(*) from messages where chat_id={chat['id']} and text is null") == "0"
    expect(request("POST", f"/offers/{offer['id']}/view", a), 200)
    viewed = expect(request("POST", f"/offers/{offer['id']}/view", b), 200)
    assert viewed["status"] == "VIEWED"
    expect(request("POST", f"/offers/{offer['id']}/accept", b), 200)
    expect(request("POST", f"/chats/{chat['id']}/messages", a, {"text": "Встреча"}), 200)
    message = expect(multipart("POST", f"/chats/{chat['id']}/messages", a, [("photos", png())]), 200)
    assert message["photos"]
    assert expect(request("GET", f"/chats/{chat['id']}", b), 200)["last_message"]["has_photos"]
    expect(request("GET", message["photos"][0], b), 200)
    expect(request("GET", message["photos"][0], outsider), 403)
    latest = expect(request("GET", f"/chats/{chat['id']}/history?limit=1", a), 200)
    assert latest["has_more"] and latest["items"][0]["id"] == message["id"]
    anchored = expect(request("GET", f"/chats/{chat['id']}/history?around_message_id={latest['items'][0]['id']}&limit=1", a), 200)
    assert anchored["items"][0]["id"] == message["id"] and not anchored["has_newer"]
    previous = expect(request("GET", f"/chats/{chat['id']}/history?before={message['id']}&limit=1", a), 200)["items"][0]
    newer = expect(request("GET", f"/chats/{chat['id']}/history?after={previous['id']}&limit=1", a), 200)
    assert newer["items"][0]["id"] == message["id"] and not newer["has_newer"]
    expect(request("GET", f"/chats/{chat['id']}/history", outsider), 403)
    expect(request("POST", f"/chats/{chat['id']}/read", b, {"ids": [message["id"]]}), 200)
    expect(request("POST", f"/offers/{offer['id']}/complete", a), 200)
    completed = expect(request("POST", f"/offers/{offer['id']}/complete", b), 200)
    assert completed["status"] == "COMPLETED"
    assert expect(request("GET", f"/offers/{other['id']}", a), 200)["status"] == "REJECTED"
    expect(request("GET", "/offers/counts", a), 200)
    print("Конкурентное создание переписки, просмотр, фото, история, обмен и счётчики: OK", flush=True)

    review = expect(request("POST", "/reviews", a, {"offerId": offer["id"], "rating": 5, "text": "Спасибо"}), 200)
    response = expect(request("POST", "/reviews", b, {"offerId": offer["id"], "rating": 4, "text": "Хороший обмен"}), 200)
    assert review["lots"][0]["id"] == target and response["lots"][0]["id"] == own
    expect(request("POST", f"/reviews/{review['id']}/comments", b, {"text": "Спасибо!"}), 200)
    assert expect(request("GET", f"/reviews/{review['id']}"), 200)["comments"]
    assert expect(request("GET", f"/offers/{offer['id']}", a), 200)["my_review_id"] == review["id"]
    assert expect(request("GET", f"/users/{b['id']}/reviews/distribution"), 200)["5"] == 1
    assert expect(request("GET", "/users/me/reviews/written", a), 200)["totalElements"] == 1
    expect(request("GET", "/lots?sort=rating"), 200)
    expect(request("GET", "/lots/recommendations?per_page=3", a), 200)
    expect(request("POST", "/lots/estimate", a, {"categoryId": category, "region": "Москва", "type": "PRODUCT", "title": "Лот", "description": "Описание"}), 200)
    print("Отзывы, ответы, рейтинги, рекомендации, оценка: OK", flush=True)

    complaint = expect(multipart("POST", "/complaints", b, [("complaint", {"target_type": "MESSAGE", "target_message_id": message["id"], "reason": "SPAM"}), ("photos", png())]), 200)
    expect(request("POST", "/complaints", a, {"target_type": "MESSAGE", "target_message_id": message["id"], "reason": "SPAM"}), 403)
    rows = expect(request("GET", "/moderation/complaints?target_type=MESSAGE", moderator), 200)["complaints"]
    row = next(item for item in rows if item["id"] == complaint["id"])
    expect(request("GET", row["attachments"][0]["url"], moderator), 200)
    expect(request("GET", row["attachments"][0]["url"], outsider), 403)
    expect(request("GET", row["targetMessage"]["photos"][0]["url"], moderator), 200)
    expect(request("POST", f"/moderation/complaints/{complaint['id']}/process", moderator, {"action": "ACCEPT", "moderator_comment": "Причина", "actions": [{"type": "WARN_USER"}, {"type": "HIDE_LOT"}]}), 400)
    assert not expect(request("GET", "/notifications/warnings/pending", a), 200)
    expect(request("POST", f"/moderation/complaints/{complaint['id']}/process", moderator, {"action": "ACCEPT", "moderator_comment": "Причина", "actions": [{"type": "WARN_USER"}, {"type": "FREEZE_ACCOUNT"}]}), 200)
    warning = expect(request("GET", "/notifications/warnings/pending", a), 200)[0]
    expect(request("DELETE", "/notifications", a), 200)
    assert expect(request("GET", "/notifications/warnings/pending", a), 200)
    expect(request("POST", f"/notifications/{warning['id']}/acknowledge", a), 200)
    assert not expect(request("GET", "/notifications/warnings/pending", a), 200)
    assert expect(request("GET", "/users/me", a), 200)["status"] == "FROZEN"
    expect(request("PATCH", f"/admin/users/{a['id']}/unfreeze", moderator), 200)
    expect(request("GET", "/moderation/decisions", moderator), 200)
    print("Жалобы, вложения, транзакции, предупреждения, ограничения и аудит: OK", flush=True)

    followup = approve(make_lot(b, moderator, category, "Повторный обмен"), moderator)
    expect(request("POST", "/chats", a, {"lot_id": followup, "message": "   "}), 400)
    expect(request("POST", "/chats", a, {"lot_id": followup, "message": "x" * 2001}), 400)
    assert sql(f"select count(*) from chats where lot_id={followup}") == "0"
    expect(request("POST", "/offers", a, {"target_lot_id": followup, "offer_lot_ids": [own2], "message": "x" * 501}), 400)
    next_offer = expect(request("POST", "/offers", a, {"target_lot_id": followup, "offer_lot_ids": [own2]}), 201)
    next_chat = next_offer["chat_id"]
    expect(request("POST", f"/offers/{next_offer['id']}/accept", b), 200)
    expect(request("POST", f"/offers/{next_offer['id']}/fail", a), 200)
    expect(request("PATCH", f"/admin/users/{a['id']}/freeze", moderator, {"reason": "Тест ограничения"}), 200)
    assert not expect(request("GET", f"/chats/{next_chat}", a), 200)["can_send"]
    expect(request("POST", f"/chats/{next_chat}/messages", a, {"text": "Запрещено"}), 403)
    expect(request("PATCH", f"/admin/users/{a['id']}/unfreeze", moderator), 200)
    expect(request("POST", f"/chats/{next_chat}/messages", a, {"text": "Продолжаем общение"}), 200)
    expect(request("POST", f"/chats/{next_chat}/messages", a, {"text": "Ещё сообщение"}), 200)
    assert sql(f"select count(*) from notifications where user_id={b['id']} and group_key='/chats?chat={next_chat}' and not is_read") == "1"
    expect(request("PATCH", "/notifications/settings", b, {"chatMessages": False, "newOffers": False, "reviews": False, "info": False}), 200)
    expect(request("DELETE", "/notifications", b), 200)
    expect(request("POST", f"/chats/{next_chat}/messages", a, {"text": "Отключено"}), 200)
    assert sql(f"select count(*) from notifications where user_id={b['id']} and type='NEW_MESSAGE'") == "0"
    expect(request("POST", f"/admin/users/{b['id']}/warn", moderator, {"reason": "Проверка уведомлений"}), 200)
    assert expect(request("GET", "/notifications/warnings/pending", b), 200)
    expect(request("POST", "/notifications/read", b, {"all": True}), 200)
    assert expect(request("GET", "/notifications/warnings/pending", b), 200)
    expect(multipart("POST", f"/chats/{next_chat}/messages", a, [("photos", png())] * 6), 400)
    expect(multipart("POST", f"/chats/{next_chat}/messages", a, [("photos", b"not an image")]), 400)
    updated = expect(multipart("PATCH", f"/lots/{followup}", b, [("title", "Изменённый лот")]), 200)
    new_offer = expect(request("POST", "/offers", a, {"target_lot_id": approve(updated, moderator), "offer_lot_ids": [own2]}), 201)
    expect(multipart("PATCH", f"/lots/{own2}", a, [("title", "Изменение предложенного лота")]), 200)
    assert sql(f"select count(*) from messages where chat_id={next_chat} and changed_lot_id={own2}") == "1"
    expect(request("POST", f"/offers/{new_offer['id']}/cancel", a), 200)
    lot_complaint = expect(request("POST", "/complaints", a, {"target_type": "LOT", "target_lot_id": followup, "reason": "SPAM"}), 200)
    expect(request("POST", f"/moderation/complaints/{lot_complaint['id']}/process", moderator, {"action": "ACCEPT", "moderator_comment": "Причина", "actions": [{"type": "HIDE_LOT"}]}), 200)
    expect(request("GET", f"/lots/{followup}", outsider), 403)
    assert expect(request("GET", f"/lots/{followup}", b), 200)["status"] == "HIDDEN"
    expect(request("PATCH", f"/lots/{followup}/republicate", b), 409, 403, 400)
    hidden = expect(request("GET", f"/lots/{followup}", moderator), 200)
    expect(request("POST", f"/moderation/lots/{followup}/restore", moderator, {"revision": hidden["revision"]}), 200)
    print("Проверки ввода, fail, группировка, отключение уведомлений, изменения лотов и скрытие: OK", flush=True)

    archive = approve(make_lot(b, moderator, category, "Истекающий лот"), moderator)
    sql(f"update lots set expires_at=now()-interval '1 minute' where id={archive}")
    deadline = time.monotonic() + 70
    while time.monotonic() < deadline:
        if expect(request("GET", f"/lots/{archive}", b), 200)["status"] == "ARCHIVED":
            break
        time.sleep(2)
    else:
        raise AssertionError("Автоматическая архивация не произошла")
    expect(request("PATCH", f"/lots/{archive}/republicate", b), 200)
    print("Автоматическая архивация и перепубликация: OK", flush=True)
    timed_lifecycle()


if __name__ == "__main__":
    run()

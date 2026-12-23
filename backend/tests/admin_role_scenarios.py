import concurrent.futures
import os

from integration_scenarios import PASSWORD, RUN, account, expect, login, multipart, request, sql


def bootstrap_login():
    email = os.environ["EXCHANGE_TEST_BOOTSTRAP_EMAIL"]
    password = os.environ["EXCHANGE_TEST_BOOTSTRAP_PASSWORD"]
    result = expect(request("POST", "/auth/login", body={"email": email, "password": password}), 200)
    actor = {"id": result["user"]["id"], "email": email, "token": result["access_token"]["body"]}
    user = expect(request("GET", "/users/me", actor), 200)
    assert user["role"] == "ADMIN" and user["status"] == "ACTIVE" and user["email_confirmed"] is True
    return actor


def role(actor, target, value):
    return request("PATCH", f"/admin/users/{target['id']}/role", actor, {"role": value})


def run():
    admin = bootstrap_login()
    assert sql("select count(*) from users where role='1' and status='ACTIVE' and email_confirmed") == "1"
    expect(request("GET", "/notifications/settings", admin), 200)
    expect(request("GET", "/admin/users", admin), 200)
    expect(role(admin, admin, "USER"), 409)

    member = account("RoleMember")
    other = account("RoleOther")
    expect(role(member, member, "ADMIN"), 403)
    expect(request("GET", "/admin/users", member), 403)
    expect(role(admin, member, "ROOT"), 400)
    expect(role(admin, {"id": 999999999}, "ADMIN"), 404)

    email = f"unconfirmed-{RUN}@example.test"
    expect(request("POST", "/auth/register", body={"name": "Unconfirmed", "email": email, "password": PASSWORD}), 201)
    unconfirmed = login(email)
    expect(role(admin, unconfirmed, "ADMIN"), 409)
    expect(request("PATCH", f"/admin/users/{other['id']}/freeze", admin, {"reason": "Проверка роли"}), 200)
    expect(role(admin, other, "ADMIN"), 409)
    expect(request("PATCH", f"/admin/users/{other['id']}/unfreeze", admin), 200)

    expect(role(admin, member, "ADMIN"), 200)
    expect(role(admin, member, "ADMIN"), 200)
    assert expect(request("GET", "/users/me", member), 200)["role"] == "ADMIN"
    expect(request("GET", "/admin/users", member), 200)
    expect(role(member, other, "ADMIN"), 200)
    expect(role(admin, other, "USER"), 200)
    assert expect(request("GET", "/users/me", other), 200)["role"] == "USER"
    expect(request("GET", "/admin/users", other), 403)
    expect(multipart("PATCH", "/users/me", other, [("name", "Updated member")]), 200)
    expect(request("GET", "/admin/users", other), 403)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        changes = [pool.submit(role, actor, actor, "USER") for actor in (admin, member)]
        outcomes = [change.result()[0] for change in changes]
    assert sorted(outcomes) == [200, 409], outcomes
    assert sql("select count(*) from users where role='1' and status='ACTIVE' and email_confirmed") == "1"
    remaining = member if outcomes[0] == 200 else admin
    expect(request("GET", "/admin/users", remaining), 200)
    expect(role(remaining, admin, "ADMIN"), 200)
    expect(role(admin, member, "USER"), 200)
    assert sql("select count(*) from users where role='1' and status='ACTIVE' and email_confirmed") == "1"

    for action in ("Назначение администратора", "Снятие прав администратора"):
        journal = expect(request("GET", "/moderation/decisions", admin), 200)
        assert any(entry["action"] == action for entry in journal["content"])

    print("Bootstrap, permissions, role grant/revoke, old JWT, audit, last admin and concurrent changes: OK", flush=True)


if __name__ == "__main__":
    run()

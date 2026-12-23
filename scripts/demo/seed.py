#!/usr/bin/env python3
"""Seed a new or existing Compose database via the real application API.

Uses the local server's signing key solely in memory to act as the three
participants. On a clean database two demo users are created alongside the
bootstrap administrator. Existing account settings are preserved.
"""
import argparse
import base64
import fcntl
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime

from data import PRODUCTS, DRAFTS, MODERATION, REJECTED, ARCHIVED, OFFERS, owner

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
API = 'http://127.0.0.1:8080/api/v1'
PREFIX = 'menyaemsya-demo-v1-'
SLOTS = (2, 3, 4)
DEMO_USERS = (
    ('demo.ivan@example.invalid', 'Иван Иванов', 'Московская область'),
    ('demo.alexey@example.invalid', 'Алексей Смирнов', 'Свердловская область'),
)


def compose(*args, **kwargs):
    return subprocess.run(['docker', 'compose', *args], cwd=ROOT, check=True, **kwargs)


def sql(statement):
    return compose('exec', '-T', 'db', 'sh', '-lc',
                   'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
                   input=statement, text=True, capture_output=True).stdout.strip()


def rows(query):
    return json.loads(sql(f"SELECT coalesce(json_agg(t), '[]'::json) FROM ({query}) t;"))


def quote(text):
    return "'" + text.replace("'", "''") + "'"


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def photo(number, view):
    return HERE / 'photos' / f'{number:02d}-{view}.jpg'


def multipart(fields, files):
    boundary = uuid.uuid4().hex
    body = bytearray()
    for key, value in fields.items():
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n'.encode())
        if isinstance(value, tuple):
            value, content_type = value
            body.extend(f'Content-Type: {content_type}\r\n'.encode())
        body.extend(b'\r\n')
        body.extend(str(value).encode())
        body.extend(b'\r\n')
    for key, path in files:
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"; filename="{path.name}"\r\nContent-Type: image/jpeg\r\n\r\n'.encode())
        body.extend(path.read_bytes())
        body.extend(b'\r\n')
    body.extend(f'--{boundary}--\r\n'.encode())
    return body, f'multipart/form-data; boundary={boundary}'


class Seed:
    def __init__(self, account_ids=None, api_url=API):
        self.api = api_url.rstrip('/')
        parsed = urllib.parse.urlsplit(self.api)
        if parsed.scheme != 'http' or parsed.hostname not in {'localhost', '127.0.0.1', '::1'} or parsed.username or parsed.password or parsed.path != '/api/v1' or parsed.query or parsed.fragment:
            raise RuntimeError('Укажите локальный HTTP-адрес backend с путём /api/v1.')
        accounts = self.read_accounts()
        self.accounts = {a['id']: a for a in accounts}
        admins = [a['id'] for a in accounts if str(a['role']) == '1' and self.active(a)]
        if account_ids:
            if len(set(account_ids)) != 3 or account_ids[0] not in admins or any(
                    i not in self.accounts or not self.active(self.accounts[i]) or str(self.accounts[i]['role']) != '0'
                    for i in account_ids[1:]):
                raise RuntimeError('Укажите ID активного администратора и двух разных подтверждённых пользователей.')
            self.admin = account_ids[0]
            self.participants = dict(zip(SLOTS, account_ids))
        else:
            if len(admins) != 1:
                raise RuntimeError('Ожидается один активный администратор либо явный выбор --accounts.')
            self.admin = admins[0]
            others = [a for a in accounts if a['id'] != self.admin]
            demo_emails = {email for email, _, _ in DEMO_USERS}
            if all(a['email'] in demo_emails for a in others):
                if any(not self.active(a) or str(a['role']) != '0' for a in others):
                    raise RuntimeError('Существующий демонстрационный аккаунт недоступен.')
                by_email = {a['email']: a['id'] for a in others}
                self.participants = {2: self.admin, **{slot: by_email[email] for slot, (email, _, _) in zip(SLOTS[1:], DEMO_USERS) if email in by_email}}
            elif len(others) == 2 and all(self.active(a) and str(a['role']) == '0' for a in others):
                self.participants = dict(zip(SLOTS, [self.admin, *[a['id'] for a in others]]))
            else:
                raise RuntimeError('В базе есть другие аккаунты. Выберите три участника через --accounts.')
        configured = compose('exec', '-T', 'backend', 'sh', '-lc', 'printf %s "$JWT_SECRET_ACCESS"', capture_output=True).stdout
        self.secret = base64.b64decode(configured)
        if len(self.secret) < 32:
            raise RuntimeError('Некорректный JWT_SECRET_ACCESS в локальном backend.')
        self.lots = {}
        self.offers = []
        self.chats = []
        self.complaints = []

    @staticmethod
    def read_accounts():
        return rows('SELECT id,email,name,role,status,email_confirmed FROM users WHERE deleted_at IS NULL ORDER BY id')

    @staticmethod
    def active(account):
        return account['status'] == 'ACTIVE' and account['email_confirmed']

    def owner(self, number):
        return self.participants[owner(number)]

    def setup_accounts(self, backup_path):
        missing = [(slot, *details) for slot, details in zip(SLOTS[1:], DEMO_USERS) if slot not in self.participants]
        if not missing:
            return
        credentials = [{'email': email, 'password': secrets.token_urlsafe(24)} for _, email, _, _ in missing]
        credentials_path = backup_path / 'demo-credentials.json'
        credentials_path.write_text(json.dumps(credentials, ensure_ascii=False, indent=2) + '\n')
        credentials_path.chmod(0o600)
        # Registration sends confirmation mail and requires SMTP. Create only the
        # explicitly reserved demo accounts locally, with BCrypt and default settings.
        extension = rows("SELECT n.nspname AS schema FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto'")
        schema = '"' + (extension[0]['schema'] if extension else 'public').replace('"', '""') + '"'
        statements = ['BEGIN;']
        if not extension:
            statements.append('CREATE EXTENSION pgcrypto WITH SCHEMA public;')
        for (_, email, name, region), credential in zip(missing, credentials):
            statements.append(f"WITH demo AS (INSERT INTO users (email,password,name,region,email_confirmed,status,role,created_at,updated_at) VALUES ({quote(email)}, {schema}.crypt({quote(credential['password'])}, {schema}.gen_salt('bf', 10)), {quote(name)}, {quote(region)}, true, 'ACTIVE', '0', now(), now()) RETURNING id) INSERT INTO notification_settings (user_id,new_offers,chat_messages,reviews,info) SELECT id,true,true,true,true FROM demo;")
        if not extension:
            statements.append('DROP EXTENSION pgcrypto;')
        statements.append('COMMIT;')
        sql('\n'.join(statements))
        self.accounts = {a['id']: a for a in self.read_accounts()}
        by_email = {a['email']: a['id'] for a in self.accounts.values()}
        for slot, email, _, _ in missing:
            self.participants[slot] = by_email[email]
        print(f'Пароли новых демо-аккаунтов: {credentials_path.relative_to(ROOT)}', flush=True)

    def setup_categories(self):
        definitions = json.loads((HERE / 'categories.json').read_text())
        existing = {c['slug']: c for c in rows('SELECT id,slug,parent_id,active FROM categories')}
        self.categories = {}
        for category in definitions:
            slug = category['slug']
            parent_id = self.categories[category['parent']] if category['parent'] else None
            previous = existing.get(slug)
            if previous:
                if not previous['active'] or previous['parent_id'] != parent_id:
                    raise RuntimeError(f'Категория {slug} неактивна или имеет другого родителя.')
                self.categories[slug] = previous['id']
            else:
                response = self.request(self.admin, 'POST', '/categories', {
                    'name': category['name'], 'slug': slug, 'parentId': parent_id, 'isActive': True})
                self.categories[slug] = response['id']

    def token(self, account_id, seconds=180):
        account = self.accounts[account_id]
        algo = 'HS512' if len(self.secret) >= 64 else 'HS384' if len(self.secret) >= 48 else 'HS256'
        header = b64(json.dumps({'alg': algo}).encode())
        payload = b64(json.dumps({'sub': account['email'], 'exp': int(time.time()) + seconds,
                                  'role': 'ADMIN' if account_id == self.admin else 'USER'}).encode())
        value = f'{header}.{payload}'
        digest = getattr(hashlib, 'sha' + algo[2:])
        return f'{value}.{b64(hmac.new(self.secret, value.encode(), digest).digest())}'

    def request(self, account, method, path, data=None, files=None):
        headers = {'Authorization': f'Bearer {self.token(account)}'}
        body = None
        if files is not None:
            body, headers['Content-Type'] = multipart(data or {}, files)
        elif data is not None:
            body = json.dumps(data, ensure_ascii=False).encode()
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(self.api + path, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                value = response.read()
        except urllib.error.HTTPError as error:
            raise RuntimeError(f'{method} {path}: HTTP {error.code}: {error.read().decode()}') from None
        return json.loads(value).get('data') if value else None

    def backup(self):
        os.umask(0o077)
        path = ROOT / '.demo-backups' / ('seed-' + datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
        path.mkdir(parents=True, mode=0o700)
        with (path / 'database.dump').open('wb') as stream:
            compose('exec', '-T', 'db', 'sh', '-lc', 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"', stdout=stream)
        with (path / 'uploads.tar.gz').open('wb') as stream:
            compose('exec', '-T', 'backend', 'tar', '-C', '/app', '-czf', '-', 'uploads', stdout=stream)
        print(f'Резервная копия: {path.relative_to(ROOT)}', flush=True)
        return path

    def seed_lots(self):
        existing = {r['draft_key']: r for r in rows(f"SELECT id,user_id,draft_key,status FROM lots WHERE draft_key LIKE '{PREFIX}%' ORDER BY id")}
        preferences = {2: 'electronics', 3: 'hobbies-and-entertainment', 4: 'home-hobbies-and-leisure'}
        pickup = {18, 19, 27, 28, 30, 31, 32, 33, 35, 36, 37, 41, 42, 43, 44, 45, 46, 48, 49, 50, 53, 54}
        regional_exceptions = {27, 29}
        for number, (title, category, cost, description, wishes) in enumerate(PRODUCTS, 1):
            account = self.owner(number)
            key = PREFIX + str(number)
            stored = existing.get(key)
            if stored:
                if stored['user_id'] != account:
                    raise RuntimeError('Ключ черновика принадлежит другому аккаунту.')
                lot_id = stored['id']
                lot = self.request(account, 'GET', f'/lots/{lot_id}')
            else:
                region = 'Московская область' if owner(number) == 3 else 'Свердловская область'
                # Nearby listings enable local exchange while some physical goods can be shipped.
                if number in regional_exceptions:
                    region = 'Свердловская область'
                fields = {'draftKey': key, 'title': title, 'description': description, 'categoryId': self.categories[category],
                          'region': region, 'type': 'SERVICE' if 41 <= number <= 50 or number in {53, 54} else 'PRODUCT',
                          'deliveryMethod': 'PICKUP' if number in pickup else ('DELIVERY' if number in {10, 14, 47} else 'BOTH'),
                          'estimatedCost': cost, 'wants[0].wantType': 'KEYWORDS', 'wants[0].keywords': wishes,
                          'wants[1].wantType': 'CATEGORY', 'wants[1].targetCategoryId': self.categories[preferences[owner(number)]]}
                if number % 4 == 0:
                    fields['wants[2].wantType'] = 'ANY'
                lot = self.request(account, 'POST', '/lots/drafts', fields,
                                   [('photos', photo(number, 1)), ('photos', photo(number, 2))])
                lot_id = lot['id']
            self.lots[number] = lot_id
            if number not in DRAFTS and lot['status'] == 'DRAFT':
                lot = self.request(account, 'POST', f'/lots/drafts/{lot_id}/submit', {'revision': lot['revision']})
            if number not in MODERATION and number not in DRAFTS and lot['status'] == 'MODERATION':
                data = {'revision': lot['revision']}
                action = 'reject' if number in REJECTED else 'approve'
                if number in REJECTED:
                    data['reason'] = REJECTED[number]
                self.request(self.admin, 'POST', f'/moderation/lots/{lot_id}/{action}', data)
            print(f'Лот {number:02d}: {lot_id} {title}', flush=True)

    def mark_read(self, account, chat, preserve_last=False):
        messages = self.request(account, 'GET', f'/chats/{chat}/messages')
        unread = [m['id'] for m in messages if m['sender_id'] != account and not m['read_at']]
        if preserve_last and unread:
            unread.pop()
        if unread:
            self.request(account, 'POST', f'/chats/{chat}/read', {'ids': unread})

    def seed_offer(self, index, scenario):
        target, offered, desired, intro, dialogue, reviews = scenario
        initiator, recipient = self.owner(offered[0]), self.owner(target)
        assert initiator != recipient and all(self.owner(n) == initiator for n in offered)
        target_id = self.lots[target]
        matches = rows(f'SELECT id FROM offers WHERE target_lot_id={target_id} AND initiator_id={initiator} AND message={quote(intro)}')
        if matches:
            offer = self.request(initiator, 'GET', f"/offers/{matches[0]['id']}")
        else:
            offer = self.request(initiator, 'POST', '/offers', {'target_lot_id': target_id,
                                 'offer_lot_ids': [self.lots[n] for n in offered], 'message': intro})
        oid, chat = offer['id'], offer['chat_id']
        self.offers.append(oid)
        self.chats.append(chat)
        # The complete transcript is sent before closing a deal. After a successful
        # run archived conversations are skipped, preserving their read state.
        if offer['status'] in {'SENT', 'VIEWED', 'ACCEPTED', 'HALF_COMPLETED'}:
            existing = self.request(initiator, 'GET', f'/chats/{chat}/messages')
            known = {(m['sender_id'], m['text']) for m in existing}
            attachments = {(3, 1): 24, (10, 2): 15, (11, 1): 15, (12, 1): 4, (13, 1): 9, (16, 1): 31}
            for i, message in enumerate(dialogue):
                sender = recipient if i % 2 == 0 else initiator
                if (sender, message) in known:
                    continue
                number = attachments.get((index, i))
                if number:
                    self.request(sender, 'POST', f'/chats/{chat}/messages', {'text': message}, [('photos', photo(number, 2))])
                else:
                    self.request(sender, 'POST', f'/chats/{chat}/messages', {'text': message})
            if not matches or len(known) < len(dialogue) + 1:
                self.mark_read(recipient, chat, preserve_last=index % 3 == 0)
                self.mark_read(initiator, chat, preserve_last=index % 3 != 0 and desired not in {'COMPLETED', 'REJECTED'})
        status = offer['status']
        if status == 'SENT' and desired != 'SENT':
            status = self.request(recipient, 'POST', f'/offers/{oid}/view')['status']
        if status in {'SENT', 'VIEWED'}:
            action = {'REJECTED': 'reject', 'CANCELLED': 'cancel', 'ACCEPTED': 'accept', 'HALF_COMPLETED': 'accept', 'COMPLETED': 'accept'}.get(desired)
            if action:
                status = self.request(initiator if action == 'cancel' else recipient, 'POST', f'/offers/{oid}/{action}')['status']
        if desired in {'COMPLETED', 'HALF_COMPLETED'} and status in {'ACCEPTED', 'HALF_COMPLETED'}:
            offer = self.request(initiator, 'GET', f'/offers/{oid}')
            if not offer['initiatorCompleted']:
                offer = self.request(initiator, 'POST', f'/offers/{oid}/complete')
            if desired == 'COMPLETED' and not offer['recipientCompleted']:
                offer = self.request(recipient, 'POST', f'/offers/{oid}/complete')
            status = offer['status']
        if reviews and status == 'COMPLETED':
            for author, reviewer, (rating, review, reply) in zip((initiator, recipient), (recipient, initiator), reviews):
                review_rows = rows(f'SELECT id FROM reviews WHERE offer_id={oid} AND author_id={author}')
                if review_rows:
                    review_id = review_rows[0]['id']
                else:
                    review_id = self.request(author, 'POST', '/reviews', {'offerId': oid, 'rating': rating, 'text': review})['id']
                if reply and not rows(f'SELECT id FROM review_comments WHERE review_id={review_id} AND text={quote(reply)}'):
                    self.request(reviewer, 'POST', f'/reviews/{review_id}/comments', {'text': reply})
        print(f'Обмен {index:02d}: {oid}, {status}, чат {chat}', flush=True)

    def seed_complaints(self):
        # Demonstration records are restricted to seeded lots/messages, and target
        # the existing users only in the explicitly requested complaint scenarios.
        evidence_text = OFFERS[4][4][2]
        message = next(m for m in self.request(self.participants[4], 'GET', f'/chats/{self.chats[4]}/messages') if m['sender_id'] == self.participants[2] and m['text'] == evidence_text)
        samples = [
            (4, 'LOT', self.lots[7], 'DESCRIPTION_MISMATCH', 'Покупатель уточняет состояние батареи: прошу проверить, достаточно ли информации в объявлении.', 'REJECT', 'На фото и в описании указано состояние, объективных нарушений не выявлено.'),
            (2, 'LOT', self.lots[11], 'OTHER', 'В описании ноутбука хотелось бы уточнить тип матрицы и комплектацию.', None, None),
            (3, 'LOT', self.lots[37], 'DESCRIPTION_MISMATCH', 'На снимке нижней части видны следы пыли, хотя указана свежая щётка. Нужна проверка.', None, None),
            (4, 'USER', 3, 'OTHER', 'Участник ответил на предложение только на следующий день. Хотелось бы уточнить правила обратной связи.', 'REJECT', 'Срок ответа на предложение не регламентирован. Оснований для ограничения нет.'),
            (3, 'USER', 4, 'OTHER', 'Несколько раз менялись условия встречи. Просьба проверить переписку и уточнить рекомендации участнику.', None, None),
            (4, 'MESSAGE', message['id'], 'DESCRIPTION_MISMATCH', 'В сообщении сказано, что все детали игры пересчитаны, но после встречи обнаружилось повреждение карт.', None, None),
            (4, 'LOT', self.lots[20], 'DESCRIPTION_MISMATCH', 'При осмотре штатива выяснилось, что фиксатор площадки не удерживает камеру. Прошу проверить описание перед повторной публикацией.', 'ACCEPT', 'Объявление скрыто до проверки фиксатора площадки и уточнения состояния штатива.'),
        ]
        for author, target_type, target_id, reason, comment, decision, explanation in samples:
            author = self.participants[author]
            if target_type == 'USER':
                target_id = self.participants[target_id]
            column = {'LOT': 'target_lot_id', 'USER': 'target_user_id', 'MESSAGE': 'target_message_id'}[target_type]
            prior = rows(f'SELECT id,status FROM complaints WHERE author_id={author} AND {column}={target_id} AND comment={quote(comment)}')
            if prior:
                complaint_id, status = prior[0]['id'], prior[0]['status']
            else:
                payload = {'target_type': target_type, column: target_id, 'reason': reason, 'comment': comment}
                if reason == 'OTHER':
                    payload['custom_reason'] = 'Уточнение информации об обмене'
                if target_type == 'LOT' and target_id == self.lots[20]:
                    result = self.request(author, 'POST', '/complaints', {'complaint': (json.dumps(payload, ensure_ascii=False), 'application/json')}, [('photos', photo(20, 2))])
                else:
                    result = self.request(author, 'POST', '/complaints', payload)
                complaint_id, status = result['id'], result['status']
            self.complaints.append(complaint_id)
            if status == 'PENDING' and decision:
                actions = [{'type': 'HIDE_LOT', 'lot_id': target_id}] if decision == 'ACCEPT' else []
                self.request(self.admin, 'POST', f'/moderation/complaints/{complaint_id}/process', {'action': decision, 'moderator_comment': explanation, 'actions': actions})
        print(f'Жалобы: {len(self.complaints)}', flush=True)

    def mark_notifications(self):
        seeded = ','.join(quote('/lots/' + str(lot)) for lot in self.lots.values())
        for account in self.participants.values():
            notices = rows(f"SELECT id FROM notifications WHERE user_id={account} AND type='APPROVE_LOT_MODERATOR' AND link IN ({seeded}) AND NOT is_read AND id % 3 <> 0 AND (expires_at IS NULL OR expires_at > now())")
            if notices:
                self.request(account, 'POST', '/notifications/read', {'notification_ids': [n['id'] for n in notices]})

    def archive_lots(self):
        # There is no manual archive endpoint. Move only the demo lots' publication
        # and expiration dates into the past; the normal scheduled job archives them.
        ids = ','.join(str(self.lots[n]) for n in sorted(ARCHIVED))
        sql(f"UPDATE lots SET published_at=now()-interval '31 days', expires_at=now()-interval '1 day' WHERE id IN ({ids}) AND status='ACTIVE' AND draft_key LIKE '{PREFIX}%';")
        for _ in range(75):
            remaining = rows(f"SELECT id FROM lots WHERE id IN ({ids}) AND status='ACTIVE'")
            if not remaining:
                return
            time.sleep(1)
        raise RuntimeError('Фоновая архивация ещё не завершена. Повторный запуск безопасен.')

    def report(self):
        lot_ids = ','.join(map(str, self.lots.values()))
        offer_ids = ','.join(map(str, self.offers))
        chat_ids = ','.join(map(str, self.chats))
        complaint_ids = ','.join(map(str, self.complaints))
        lot_links = ','.join(quote('/lots/' + str(lot)) for lot in self.lots.values())
        offer_links = ','.join(quote('/offers/' + str(offer)) for offer in self.offers)
        chat_links = ' OR '.join(f"link LIKE '/chats?chat={chat}&%'" for chat in self.chats)
        review_links = f"substring(link from '#review-([0-9]+)$') IN (SELECT id::text FROM reviews WHERE offer_id IN ({offer_ids}))"
        notification_filter = f'link IN ({lot_links},{offer_links}) OR {chat_links} OR {review_links}'
        report = {
            'lots': rows(f'SELECT status,count(*) FROM lots WHERE id IN ({lot_ids}) GROUP BY status ORDER BY status'),
            'lot_types': rows(f'SELECT type,count(*) FROM lots WHERE id IN ({lot_ids}) GROUP BY type ORDER BY type'),
            'lot_owners': rows(f'SELECT user_id,count(*) FROM lots WHERE id IN ({lot_ids}) GROUP BY user_id ORDER BY user_id'),
            'lot_photos': sql(f'SELECT count(*) FROM lot_photo WHERE lot_id IN ({lot_ids})'),
            'wants': sql(f'SELECT count(*) FROM want WHERE lot_id IN ({lot_ids})'),
            'offers': rows(f'SELECT status,count(*) FROM offers WHERE id IN ({offer_ids}) GROUP BY status ORDER BY status'),
            'offer_items': sql(f'SELECT count(*) FROM offer_items WHERE offer_id IN ({offer_ids})'),
            'chats': sql(f'SELECT count(*) FROM chats WHERE id IN ({chat_ids})'),
            'messages': sql(f'SELECT count(*) FROM messages WHERE chat_id IN ({chat_ids})'),
            'unread_messages': sql(f'SELECT count(*) FROM messages WHERE chat_id IN ({chat_ids}) AND read_at IS NULL'),
            'message_photos': sql(f'SELECT count(*) FROM message_photos WHERE message_id IN (SELECT id FROM messages WHERE chat_id IN ({chat_ids}))'),
            'archived_chats': sql(f'SELECT count(*) FROM chats WHERE id IN ({chat_ids}) AND archived_at IS NOT NULL'),
            'reviews': rows(f'SELECT rating,count(*) FROM reviews WHERE offer_id IN ({offer_ids}) GROUP BY rating ORDER BY rating'),
            'review_comments': sql(f'SELECT count(*) FROM review_comments WHERE review_id IN (SELECT id FROM reviews WHERE offer_id IN ({offer_ids}))'),
            'complaints': rows(f'SELECT status,count(*) FROM complaints WHERE id IN ({complaint_ids}) GROUP BY status ORDER BY status'),
            'complaint_attachments': sql(f'SELECT count(*) FROM complaint_attachments WHERE complaint_id IN ({complaint_ids})'),
            'notifications': rows(f'SELECT user_id,is_read,count(*) FROM notifications WHERE ({notification_filter}) GROUP BY user_id,is_read ORDER BY user_id,is_read'),
            'moderation_decisions': rows(f"SELECT action,count(*) FROM moderation_decisions WHERE (target_id IN ({lot_ids}) AND href IN ({lot_links})) OR (target_id IN ({complaint_ids}) AND action LIKE 'Жалоба%') GROUP BY action ORDER BY action"),
        }
        print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)

    def run(self):
        # Verify the entire set of source files and each account before changing data.
        for n in range(1, len(PRODUCTS) + 1):
            for view in (1, 2):
                if not photo(n, view).is_file() or photo(n, view).stat().st_size > 8 * 1024 * 1024:
                    raise RuntimeError(f'Некорректное фото лота {n}, ракурс {view}')
        for account in self.participants.values():
            profile = self.request(account, 'GET', '/users/me')
            if profile['id'] != account:
                raise RuntimeError('Проверка сессии аккаунта не прошла.')
        for existing in rows(f"SELECT user_id,draft_key FROM lots WHERE draft_key LIKE '{PREFIX}%'"):
            number = int(existing['draft_key'][len(PREFIX):])
            if self.participants.get(owner(number)) != existing['user_id']:
                raise RuntimeError('Выбранные аккаунты не совпадают с владельцами ранее созданных демо-лотов.')
        backup_path = self.backup()
        self.setup_accounts(backup_path)
        self.setup_categories()
        for account in self.participants.values():
            if self.request(account, 'GET', '/users/me')['id'] != account:
                raise RuntimeError('Проверка сессии аккаунта не прошла.')
        self.seed_lots()
        for i, scenario in enumerate(OFFERS, 1):
            self.seed_offer(i, scenario)
        self.seed_complaints()
        self.mark_notifications()
        self.archive_lots()
        self.report()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Apply demo data to the existing local Compose database')
    parser.add_argument('--accounts', type=int, nargs=3, metavar=('ADMIN', 'USER1', 'USER2'), help='Use three existing accounts in this order')
    parser.add_argument('--api-url', default=API, help='Local backend API URL including /api/v1')
    args = parser.parse_args()
    if not args.apply:
        parser.error('Укажите --apply для наполнения локальной базы.')
    lock_dir = ROOT / '.demo-backups'
    lock_dir.mkdir(mode=0o700, exist_ok=True)
    with (lock_dir / 'seed.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        Seed(args.accounts, args.api_url).run()

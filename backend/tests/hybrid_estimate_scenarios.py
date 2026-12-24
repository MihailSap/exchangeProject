import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from integration_scenarios import RUN, account, approve, expect, multipart, png, request


class Provider(BaseHTTPRequestHandler):
    calls = []

    def do_POST(self):
        assert self.path == "/api/v1/chat/completions"
        assert self.headers["Authorization"] == "Bearer integration-key"
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        messages = body["messages"]
        content = messages[-1]["content"]
        data, _ = json.JSONDecoder().raw_decode(content[0]["text"].split("Входные данные: ", 1)[1])
        search = bool(body.get("tools"))
        evidence_review = body["response_format"]["json_schema"]["name"] == "market_evidence"
        Provider.calls.append((search, data, content))
        assert body["response_format"]["type"] == "json_schema"
        assert body["model"]
        if data.get("title", "").endswith("failure"):
            self.send_response(503)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"error":{"message":"Unavailable"}}')
            return
        if search or evidence_review:
            if search:
                tool = body["tools"][0]
                assert tool["type"] == "openrouter:web_search" and tool["parameters"]["max_uses"] == 2
                assert body["tool_choice"] == "required"
            product = data["product"]
            sources = [
                {"title": f"{product} — предложение 1", "url": "https://market-one.example.test/1", "price": 18000, "evidence": f"«{product} … Стоимость 18 000 ₽»"},
                {"title": f"{product} — предложение 2", "url": "https://market-two.example.test/2", "price": 20000, "evidence": f"{product}. Цена 20 000 руб."},
                {"title": f"{product} — предложение 3", "url": "https://www.avito.ru/moskva/products/item_1234567890", "price": 22000, "evidence": f"{product}. 22000.00р."},
                {"title": f"{product} — fabricated", "url": "https://fake.example.test/4", "price": 500, "evidence": f"{product}. 500 ₽"},
                {"title": f"{product} — wrong price", "url": "https://market-five.example.test/5", "price": 100, "evidence": f"{product}. 100 ₽"},
                {"title": f"{product} — поисковая категория", "url": "https://www.avito.ru/moskva/computers-ASgB?q=product", "price": 1000, "evidence": f"{product}. 1 000 ₽"},
                {"title": "Different model", "url": "https://market-six.example.test/6", "price": 300, "evidence": "Different model. 300 ₽"},
            ]
            annotations = [{"type": "url_citation", "url_citation": {"url": item["url"], "title": item["title"], "content": item["evidence"]}} for item in [*sources[:3], *sources[5:]]]
            annotations[0]["url_citation"]["content"] = f"{product}. Подробное описание, наличие. Стоимость 18 000 ₽"
            annotations.append({"type": "url_citation", "url_citation": {"url": sources[4]["url"], "title": f"{product} — other", "content": f"{product}. 22 000 ₽"}})
            if data["product"] == "Insufficient product":
                annotations = []
            if data["product"] == "Single product":
                annotations = annotations[:1]
            result = {"comparables": sources}
        else:
            title = data["title"]
            selected = [lot["id"] for lot in data["candidates"] if lot["title"].startswith(title)]
            result = {"product": title, "characteristics": ["128 ГБ"], "condition": "Видимые повреждения отсутствуют", "searchQuery": title, "identityTerms": [title], "comparableIds": selected + [99999999]}
            annotations = []
        response = json.dumps({"usage": {"server_tool_use_details": {"web_search_requests": 1 if search else 0}}, "choices": [{"finish_reason": "stop", "message": {"content": json.dumps(result), "annotations": annotations}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)

    def log_message(self, *args):
        pass


def make_comparable(seller, admin, category, title, price):
    lot = expect(multipart("POST", "/lots", seller, [("title", title), ("description", "Достаточное описание, состояние хорошее"), ("category_id", category), ("region", "Москва"), ("type", "PRODUCT"), ("delivery_method", "BOTH"), ("estimated_cost", price), ("photos", png()), ("wants[0].wantType", "ANY")]), 201)
    approve(lot, admin)
    return lot


def run():
    port = int(os.environ.get("EXCHANGE_TEST_OPENROUTER_PORT", "18091"))
    provider = ThreadingHTTPServer(("127.0.0.1", port), Provider)
    thread = threading.Thread(target=provider.serve_forever, daemon=True)
    thread.start()
    try:
        owner, seller, admin = account("EstimateOwner"), account("EstimateSeller"), account("EstimateAdmin", True)
        category = expect(request("POST", "/categories", admin, {"name": "Estimate " + RUN, "slug": "estimate-" + RUN, "isActive": True}), 200, 201)["id"]
        for price in (10000, 12000, 14000):
            make_comparable(seller, admin, category, "Phone 128GB " + str(price), price)
        foreign = make_comparable(seller, admin, category, "Laptop 16GB", 80000)
        make_comparable(seller, admin, category, "Camera ABC", 21000)
        own = make_comparable(owner, admin, category, "Phone 128GB own", 99999)
        details = {"categoryId": category, "region": "Москва", "type": "PRODUCT", "title": "Phone 128GB", "description": "Описание смартфона", "lotId": own["id"], "photoIds": [own["photos"][0]["id"]]}
        estimate = expect(multipart("POST", "/lots/estimate", owner, [("request", details), ("photos", png())]), 200)
        assert estimate["source"] == "HYBRID" and estimate["aiStatus"] == "USED" and estimate["internalSampleCount"] == 3
        assert estimate["recommended"] == 12000 and estimate["externalSampleCount"] == 3
        assert len(Provider.calls) == 2 and not Provider.calls[0][0] and Provider.calls[1][0]
        assert sum(part["type"] == "image_url" and part["image_url"]["url"].startswith("data:image/jpeg;base64,") for part in Provider.calls[0][2]) == 2
        repeat = expect(multipart("POST", "/lots/estimate", owner, [("request", details), ("photos", png())]), 200)
        assert repeat == estimate and len(Provider.calls) == 4 and Provider.calls[3][0]
        expect(multipart("POST", "/lots/estimate", owner, [("request", {**details, "photoIds": [foreign["photos"][0]["id"]]})]), 403)
        expect(multipart("POST", "/lots/estimate", owner, [("request", {**details, "photoIds": []}), ("photos", b"not an image")]), 400)
        assert expect(request("GET", f"/lots/{own['id']}", owner), 200)["estimated_cost"] == 99999
        assert len(Provider.calls) == 4
        camera = {**details, "title": "Camera ABC", "lotId": None, "photoIds": []}
        hybrid = expect(request("POST", "/lots/estimate", owner, camera), 200)
        assert hybrid["source"] == "HYBRID" and hybrid["internalSampleCount"] == 1 and hybrid["externalSampleCount"] == 3
        assert all(source["price"] in (18000, 20000, 22000) for source in hybrid["externalSources"])
        assert all("computers-ASgB" not in source["url"] for source in hybrid["externalSources"])
        assert hybrid["minimum"] < hybrid["maximum"]
        web = expect(request("POST", "/lots/estimate", owner, {**camera, "title": "Other product"}), 200)
        assert web["source"] == "WEB" and web["recommended"] == 20000
        insufficient = expect(request("POST", "/lots/estimate", owner, {**camera, "title": "Insufficient product"}), 200)
        assert insufficient["source"] == "INSUFFICIENT" and insufficient["searchStatus"] == "NO_VERIFIED_RESULTS" and insufficient["recommended"] is None
        failed = expect(request("POST", "/lots/estimate", admin, {**camera, "title": "Provider failure"}), 200)
        assert failed["source"] == "INSUFFICIENT" and failed["aiStatus"] == "UNAVAILABLE"
        fallback = expect(request("POST", "/lots/estimate", owner, {**camera, "title": "Phone 128GB failure"}), 200)
        assert fallback["source"] == "SITE" and fallback["aiStatus"] == "UNAVAILABLE" and fallback["recommended"] == 12000
        expect(request("POST", "/lots/estimate", owner, {**camera, "title": "Another request"}), 429)
        single = expect(request("POST", "/lots/estimate", admin, {**camera, "title": "Single product"}), 200)
        assert single["source"] == "WEB" and single["internalSampleCount"] == 0 and single["externalSampleCount"] == 1
        assert single["recommended"] == single["minimum"] == single["maximum"] == 18000
        used = expect(request("POST", "/lots/estimate", admin, {**camera, "description": "Б/у, исправный товар"}), 200)
        assert used["source"] == "INSUFFICIENT" and used["externalSampleCount"] == 0
        print("Hybrid estimate: image selection, mandatory web search, repeated estimation, external evidence, hybrid/web, single web price, insufficient data and provider failure OK", flush=True)
    finally:
        provider.shutdown()
        provider.server_close()
        thread.join()


if __name__ == "__main__":
    run()

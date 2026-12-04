import uuid


def test_create_ticket_returns_201_with_defaults(client, payload):
    r = client.post("/tickets", json=payload())
    assert r.status_code == 201
    body = r.json()
    uuid.UUID(body["id"])
    assert body["created_at"] == body["updated_at"]
    assert (body["category"], body["priority"], body["status"]) == ("other", "medium", "new")
    assert body["resolved_at"] is None
    assert r.headers["location"] == "/tickets/%s" % body["id"]


def test_create_ticket_invalid_returns_400_with_field_details(client, payload):
    r = client.post("/tickets", json=payload(customer_email="nope", subject=""))
    assert r.status_code == 400
    fields = {d["field"] for d in r.json()["error"]["details"]}
    assert {"customer_email", "subject"} <= fields


def test_get_ticket_and_404_for_unknown(client, payload):
    created = client.post("/tickets", json=payload()).json()
    assert client.get("/tickets/%s" % created["id"]).json()["id"] == created["id"]
    r = client.get("/tickets/%s" % uuid.uuid4())
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_malformed_uuid_is_400_not_500(client):
    assert client.get("/tickets/not-a-uuid").status_code == 400


def test_list_tickets_filters_by_category_priority_status(client, payload):
    client.post("/tickets", json=payload(category="billing_question", priority="high"))
    client.post("/tickets", json=payload(category="bug_report", priority="low", status="closed"))
    assert client.get("/tickets").json()["total"] == 2
    assert client.get("/tickets", params={"category": "billing_question"}).json()["total"] == 1
    assert client.get("/tickets", params={"priority": "low"}).json()["total"] == 1
    assert client.get("/tickets", params={"status": "closed"}).json()["total"] == 1
    assert client.get("/tickets", params={"status": "bogus"}).status_code == 400


def test_list_pagination_search_and_newest_first(client, payload):
    for i in range(5):
        client.post("/tickets", json=payload(subject="ticket %d" % i, tags=["vip"] if i == 0 else []))
    page = client.get("/tickets", params={"limit": 2, "offset": 1}).json()
    assert page["total"] == 5 and [t["subject"] for t in page["items"]] == ["ticket 3", "ticket 2"]
    assert client.get("/tickets", params={"q": "TICKET 4"}).json()["total"] == 1
    assert client.get("/tickets", params={"tag": "vip"}).json()["total"] == 1
    assert client.get("/tickets", params={"limit": 0}).status_code == 400


def test_update_ticket_changes_fields_and_updated_at(client, payload):
    t = client.post("/tickets", json=payload()).json()
    r = client.put("/tickets/%s" % t["id"], json={"status": "in_progress", "assigned_to": "agent.anna"})
    body = r.json()
    assert r.status_code == 200 and body["status"] == "in_progress" and body["assigned_to"] == "agent.anna"
    assert body["updated_at"] >= t["updated_at"] and body["subject"] == t["subject"]
    assert client.put("/tickets/%s" % t["id"], json={"assigned_to": None}).json()["assigned_to"] is None


def test_update_rejects_empty_null_and_server_fields(client, payload):
    t = client.post("/tickets", json=payload()).json()
    url = "/tickets/%s" % t["id"]
    assert client.put(url, json={}).status_code == 400
    assert client.put(url, json={"subject": None}).status_code == 400
    assert client.put(url, json={"id": str(uuid.uuid4())}).status_code == 400
    assert client.put(url, json={"resolved_at": "2020-01-01T00:00:00Z"}).status_code == 400


def test_update_unknown_ticket_returns_404(client):
    assert client.put("/tickets/%s" % uuid.uuid4(), json={"status": "closed"}).status_code == 404


def test_delete_ticket_then_404(client, payload):
    t = client.post("/tickets", json=payload()).json()
    assert client.delete("/tickets/%s" % t["id"]).status_code == 204
    assert client.get("/tickets/%s" % t["id"]).status_code == 404
    assert client.delete("/tickets/%s" % t["id"]).status_code == 404


def test_unknown_route_and_security_headers(client):
    r = client.get("/nope")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    h = client.get("/tickets").headers
    assert h["x-content-type-options"] == "nosniff" and "default-src 'self'" in h["content-security-policy"]


def test_import_rejects_oversized_unknown_extension_and_record_cap(client, do_import, monkeypatch):
    import app.main as main
    import app.importers as importers

    assert do_import("notes.txt", b"x").status_code == 400
    assert do_import("data.bin", b"[]", format="json").status_code == 400  # empty array
    assert do_import("a.txt", b"[]", format="yaml").status_code == 400

    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 10)
    r = do_import("big.json", b"[" + b" " * 50 + b"]")
    assert r.status_code == 413 and r.json()["error"]["code"] == "file_too_large"

    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 1000)
    monkeypatch.setattr(importers, "MAX_IMPORT_RECORDS", 2)
    r = do_import("many.json", b"[{}, {}, {}]")
    assert r.status_code == 400 and "limit" in r.json()["error"]["message"]


def test_unhandled_errors_return_generic_500(payload):
    from fastapi.testclient import TestClient
    from app.main import create_app

    app = create_app()
    app.state.service.repo.list = lambda **kw: 1 / 0
    r = TestClient(app, raise_server_exceptions=False).get("/tickets")
    assert r.status_code == 500 and r.json()["error"]["message"] == "internal server error"
    assert r.headers["x-frame-options"] == "DENY" and r.headers["x-content-type-options"] == "nosniff"
    assert "division" not in r.text


def test_explicit_category_on_plain_create_survives_auto_classify(client, payload):
    t = client.post("/tickets", json=payload(category="bug_report", priority="low",
                                             subject="Refund", description="refund my invoice, critical")).json()
    assert t["manual_overrides"] == ["category", "priority"]
    r = client.post("/tickets/%s/auto-classify" % t["id"]).json()
    assert r["applied_fields"] == [] and r["skipped_fields"] == ["category", "priority"]
    assert client.get("/tickets/%s" % t["id"]).json()["category"] == "bug_report"


def test_oversized_upload_rejected_by_content_length_before_parsing(client, monkeypatch):
    import app.main as main

    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 10)
    r = client.post("/tickets/import", files={"file": ("a.json", b" " * 3000)})
    assert r.status_code == 413 and r.headers["x-content-type-options"] == "nosniff"


def test_create_without_labels_and_auto_classify_applies_classifier(client, payload):
    t = client.post("/tickets", params={"auto_classify": "true"}, json=payload(
        subject="Refund needed", description="Please refund my invoice, payment charged twice, critical")).json()
    assert (t["category"], t["priority"]) == ("billing_question", "urgent") and t["manual_overrides"] == []


def test_force_on_create_overrides_explicit_labels(client, payload):
    t = client.post("/tickets", params={"auto_classify": "true", "force": "true"}, json=payload(
        category="other", priority="low", subject="Refund", description="refund my invoice payment, critical")).json()
    assert (t["category"], t["priority"]) == ("billing_question", "urgent") and t["manual_overrides"] == []


def test_import_without_content_length_is_rejected(client):
    def chunks():
        yield b"--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.json\"\r\n\r\n[]\r\n--b--\r\n"

    r = client.post("/tickets/import", content=chunks(), headers={"Content-Type": "multipart/form-data; boundary=b"})
    assert r.status_code == 411


def test_format_field_is_trimmed_and_blank_falls_back_to_extension(do_import, payload):
    import json
    data = json.dumps([payload()]).encode()
    assert do_import("a.bin", data, format="  JSON ").status_code == 201
    assert do_import("a.json", data, format="   ").status_code == 201


# ---- whitespace normalisation at the API boundary -------------------------------------

def test_padded_enum_values_in_json_body_are_accepted_after_trim(client, payload):
    r = client.post("/tickets", json=payload(category=" bug_report ", priority="\thigh\n", status=" in_progress ",
                                              metadata={"source": " email ", "device_type": " mobile "}))
    body = r.json()
    assert r.status_code == 201
    assert (body["category"], body["priority"], body["status"]) == ("bug_report", "high", "in_progress")
    assert (body["metadata"]["source"], body["metadata"]["device_type"]) == ("email", "mobile")
    assert client.put("/tickets/%s" % body["id"], json={"category": " other ", "priority": " low "}).json()["category"] == "other"


def test_enum_values_stay_strict_after_trimming(client, payload):
    for field in ("category", "priority", "status"):
        assert client.post("/tickets", json=payload(**{field: " nonsense "})).status_code == 400
        assert client.post("/tickets", json=payload(**{field: "   "})).status_code == 400
    assert client.post("/tickets", json=payload(metadata={"source": " fax "})).status_code == 400
    assert client.post("/tickets", json=payload(category="BUG_REPORT")).status_code == 400  # case still matters


def test_json_import_accepts_padded_enums_and_still_rejects_invalid_ones(do_import, payload):
    import json
    data = json.dumps([payload(category=" bug_report "), payload(category=" nonsense ")]).encode()
    body = do_import("a.json", data).json()
    assert (body["successful"], body["failed"]) == (1, 1) and body["errors"][0]["errors"][0]["field"] == "category"


def test_list_filters_are_trimmed(client, payload):
    client.post("/tickets", json=payload(category="bug_report", priority="high", status="in_progress",
                                          assigned_to="bob", tags=["vip"], subject="Printer jam"))
    client.post("/tickets", json=payload(subject="Other thing"))
    for params in ({"category": " bug_report "}, {"priority": " high "}, {"status": " in_progress "},
                   {"assigned_to": " bob "}, {"tag": " vip "}, {"q": "  PRINTER  "}):
        r = client.get("/tickets", params=params)
        assert r.status_code == 200 and r.json()["total"] == 1, params


def test_whitespace_only_filters_mean_no_filter_and_bad_values_still_400(client, payload):
    client.post("/tickets", json=payload())
    client.post("/tickets", json=payload(category="bug_report"))
    for params in ({"q": "   "}, {"category": "   "}, {"assigned_to": "  "}, {"tag": " "}, {"priority": " "}, {"status": " "}):
        assert client.get("/tickets", params=params).json()["total"] == 2, params
    assert client.get("/tickets", params={"category": " nonsense "}).status_code == 400
    assert client.get("/tickets", params={"q": " " + "x" * 201}).status_code == 400


def test_assigned_to_blank_string_is_rejected_but_null_unassigns(client, payload):
    t = client.post("/tickets", json=payload(assigned_to="bob")).json()
    url = "/tickets/%s" % t["id"]
    assert client.put(url, json={"assigned_to": "   "}).status_code == 400
    assert client.get(url).json()["assigned_to"] == "bob"  # unchanged by the rejected request
    assert client.put(url, json={"assigned_to": None}).json()["assigned_to"] is None

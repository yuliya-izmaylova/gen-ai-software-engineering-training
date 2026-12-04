import logging
import uuid

import pytest

from app.classifier import classify
from app.models import Category, Priority


@pytest.mark.parametrize(
    "subject,description,category",
    [
        ("Login problem", "I forgot my password and the 2FA code is rejected", Category.account_access),
        ("App crash", "The app crashes with an error after the update", Category.technical_issue),
        ("Refund", "I need a refund for the invoice, the payment was charged twice", Category.billing_question),
        ("Feature", "It would be nice to have an enhancement for exports", Category.feature_request),
        ("Defect", "Steps to reproduce: click save. Expected saved, actual nothing. A bug", Category.bug_report),
        ("Hello", "Just saying thanks to the whole team for everything", Category.other),
    ],
)
def test_category_detection(subject, description, category):
    assert classify(subject, description).category == category


@pytest.mark.parametrize(
    "text,priority",
    [
        ("Production down, critical outage", Priority.urgent),
        ("I can’t access my data", Priority.urgent),
        ("This is blocking us, need it asap", Priority.high),
        ("A minor cosmetic glitch", Priority.low),
        ("Something happened with my thing", Priority.medium),
        ("A critical suggestion", Priority.urgent),  # precedence: urgent beats low
        ("Important but only a minor typo", Priority.high),  # high beats low
    ],
)
def test_priority_rules_and_precedence(text, priority):
    assert classify("Subject", text).priority == priority


def test_word_boundaries_prevent_false_positives():
    r = classify("Subject", "The carpool bugle is passwordless and nonsecurity related")
    assert r.category == Category.other and r.priority == Priority.medium


def test_confidence_is_bounded_and_explained():
    strong = classify("Refund", "refund invoice payment billing charged")
    weak = classify("Hello", "nothing special here at all friend")
    assert 0 <= weak.confidence < strong.confidence <= 1
    assert strong.keywords_found and "billing_question" in strong.reasoning
    assert "defaulting to 'other'" in weak.reasoning


def test_tie_breaks_by_category_order():
    r = classify("password", "slow")  # account_access 2 vs technical 1 -> account; equal case below
    assert r.category == Category.account_access
    tie = classify("login", "error")  # 1 vs 1 -> account_access first in order
    assert tie.category == Category.account_access


def test_auto_classify_endpoint_returns_full_result_and_stores_it(client, payload):
    t = client.post("/tickets", json=payload(subject="Can't access account", description="Critical: password reset is not working")).json()
    r = client.post("/tickets/%s/auto-classify" % t["id"])
    body = r.json()
    assert r.status_code == 200
    assert (body["category"], body["priority"]) == ("account_access", "urgent")
    assert 0 < body["confidence"] <= 1 and body["reasoning"] and "critical" in body["keywords_found"]
    assert body["applied_fields"] == ["category", "priority"] and body["skipped_fields"] == []
    stored = client.get("/tickets/%s" % t["id"]).json()
    assert stored["priority"] == "urgent" and stored["classification"]["confidence"] == body["confidence"]


def test_auto_classify_on_create_flag(client, payload):
    plain = client.post("/tickets", json=payload(subject="Refund please", description="refund the double charge on my invoice")).json()
    flagged = client.post("/tickets", params={"auto_classify": "true"},
                          json=payload(subject="Refund please", description="refund the double charge on my invoice")).json()
    assert plain["classification"] is None and plain["category"] == "other"
    assert flagged["category"] == "billing_question" and flagged["classification"]["confidence"] > 0


def test_manual_override_is_respected_until_forced(client, payload):
    t = client.post("/tickets", json=payload(subject="Refund", description="refund my invoice payment now")).json()
    client.put("/tickets/%s" % t["id"], json={"category": "bug_report"})
    r = client.post("/tickets/%s/auto-classify" % t["id"]).json()
    assert r["category"] == "billing_question"  # the suggestion is still reported
    assert r["skipped_fields"] == ["category"] and r["applied_fields"] == ["priority"]
    assert client.get("/tickets/%s" % t["id"]).json()["category"] == "bug_report"
    forced = client.post("/tickets/%s/auto-classify" % t["id"], params={"force": "true"}).json()
    assert forced["skipped_fields"] == []
    assert client.get("/tickets/%s" % t["id"]).json()["category"] == "billing_question"


def test_decisions_are_logged_and_unknown_ticket_is_404(client, payload, caplog):
    t = client.post("/tickets", json=payload()).json()
    with caplog.at_level(logging.INFO, logger="tickets.classification"):
        client.post("/tickets/%s/auto-classify" % t["id"])
    assert any(t["id"] in m and "category=" in m for m in caplog.messages)
    assert "jane.doe@example.com" not in caplog.text  # no PII in decision logs
    assert client.post("/tickets/%s/auto-classify" % uuid.uuid4()).status_code == 404

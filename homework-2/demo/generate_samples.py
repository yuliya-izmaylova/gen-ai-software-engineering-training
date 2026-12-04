"""Regenerate the sample + invalid data files (deterministic, fake data only).

    python demo/generate_samples.py

Writes to demo/ and mirrors everything into tests/fixtures/.
"""
import csv
import json
import random
import shutil
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent
FIXTURES = ROOT.parent / "tests" / "fixtures"

# (subject, description, category, priority-hint) - descriptions are >= 10 chars
TEMPLATES = [
    ("Cannot login to my account", "I can't access my account since this morning. The login page says the password is wrong.", "account_access"),
    ("Password reset email never arrives", "I requested a password reset three times but no email arrived in my inbox.", "account_access"),
    ("2FA code not accepted", "Two-factor codes from my authenticator app are rejected every time I sign in.", "account_access"),
    ("Locked out after failed attempts", "My account is locked out after too many attempts. Please help me sign in again.", "account_access"),
    ("App crashes on startup", "The mobile app crashes immediately after the splash screen with an error dialog.", "technical_issue"),
    ("Dashboard is very slow", "Loading the dashboard takes over a minute and sometimes shows a timeout error.", "technical_issue"),
    ("Export fails with exception", "Exporting a report fails with an exception and nothing is downloaded.", "technical_issue"),
    ("Production down for our team", "Critical: production is down for all our users, we see 500 errors everywhere.", "technical_issue"),
    ("Refund for double charge", "I was charged twice for my subscription this month and would like a refund.", "billing_question"),
    ("Invoice shows wrong VAT number", "The invoice for last month has the wrong VAT number, please issue a corrected one.", "billing_question"),
    ("Payment declined on credit card", "My payment was declined although the credit card is valid. Billing page is stuck.", "billing_question"),
    ("Question about annual billing", "Can we switch to annual billing and get a receipt for the remaining months?", "billing_question"),
    ("Please add dark mode", "It would be nice to have a dark mode. This is a minor suggestion for the next release.", "feature_request"),
    ("Feature request: CSV export", "A feature request: allow exporting the ticket list to CSV. Important for our audits.", "feature_request"),
    ("Enhancement for search filters", "An enhancement to combine search filters would improve our daily workflow a lot.", "feature_request"),
    ("Bug: save button does nothing", "Steps to reproduce: open settings, change the name, click save. Expected: saved. Actual: nothing happens.", "bug_report"),
    ("Regression in invoice PDF layout", "Since the last update the PDF layout is broken. Steps to reproduce: download any invoice. This is a regression.", "bug_report"),
    ("Cosmetic issue on profile page", "A minor cosmetic glitch: the avatar is a few pixels off on the profile page.", "other"),
    ("Security concern with shared link", "I noticed a security problem: shared links are accessible without any login. Urgent please.", "other"),
    ("General feedback", "Thanks for the great support last week, just wanted to say hello and share some feedback.", "other"),
    ("Blocking issue for release", "This is blocking our release, we need an answer asap about the API rate limits.", "technical_issue"),
]
SOURCES = ["web_form", "email", "api", "chat", "phone"]
DEVICES = ["desktop", "mobile", "tablet"]
BROWSERS = ["Chrome 120", "Firefox 121", "Safari 17", "Edge 120", ""]
STATUSES = ["new", "new", "new", "in_progress", "waiting_customer", "resolved", "closed"]
AGENTS = ["", "", "agent.anna", "agent.ben", "agent.carla"]
FIRST = ["Alice", "Bob", "Carol", "Dave", "Eve", "Frank", "Grace", "Heidi", "Ivan", "Judy"]
LAST = ["Stone", "Rivera", "Nguyen", "Kowalski", "Okafor", "Meyer", "Tanaka", "Silva"]


def make(n: int, seed: int):
    rnd = random.Random(seed)
    rows = []
    for i in range(n):
        subject, description, category = TEMPLATES[(i + seed) % len(TEMPLATES)]
        first, last = rnd.choice(FIRST), rnd.choice(LAST)
        rows.append({
            "customer_id": "CUST-%04d" % (1000 + seed * 100 + i),
            "customer_email": "%s.%s%d@example.com" % (first.lower(), last.lower(), i),
            "customer_name": "%s %s" % (first, last),
            "subject": subject,
            "description": description,
            # odd rows are left unlabeled so auto-classification has something to do
            "category": category if i % 2 == 0 else None,
            "priority": rnd.choice(["urgent", "high", "medium", "low"]) if i % 2 == 0 else None,
            "status": rnd.choice(STATUSES),
            "assigned_to": rnd.choice(AGENTS),
            "tags": rnd.sample(["vip", "mobile", "regression", "billing", "login", "ui", "api"], rnd.randint(0, 3)),
            "metadata": {
                "source": rnd.choice(SOURCES),
                "browser": rnd.choice(BROWSERS),
                "device_type": rnd.choice(DEVICES),
            },
        })
    return rows


def write_csv(path: Path, rows):
    cols = ["customer_id", "customer_email", "customer_name", "subject", "description", "category",
            "priority", "status", "assigned_to", "tags", "metadata.source", "metadata.browser", "metadata.device_type"]
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(cols)
        for r in rows:
            w.writerow([r["customer_id"], r["customer_email"], r["customer_name"], r["subject"], r["description"],
                        r["category"] or "", r["priority"] or "", r["status"], r["assigned_to"], ";".join(r["tags"]),
                        r["metadata"]["source"], r["metadata"]["browser"], r["metadata"]["device_type"]])


def write_json(path: Path, rows):
    clean = [{k: v for k, v in r.items() if v is not None and not (k == "assigned_to" and not v)} for r in rows]
    path.write_text(json.dumps(clean, indent=2), encoding="utf-8")


def write_xml(path: Path, rows):
    out = ['<?xml version="1.0" encoding="UTF-8"?>', "<tickets>"]
    for r in rows:
        out.append("  <ticket>")
        for k in ["customer_id", "customer_email", "customer_name", "subject", "description", "category",
                  "priority", "status", "assigned_to"]:
            if r[k]:
                out.append("    <%s>%s</%s>" % (k, escape(r[k]), k))
        if r["tags"]:
            out.append("    <tags>%s</tags>" % "".join("<tag>%s</tag>" % escape(t) for t in r["tags"]))
        out.append("    <metadata>")
        for k, v in r["metadata"].items():
            if v:
                out.append("      <%s>%s</%s>" % (k, escape(v), k))
        out.append("    </metadata>")
        out.append("  </ticket>")
    out.append("</tickets>")
    path.write_text("\n".join(out) + "\n", encoding="utf-8")


def write_invalid():
    good = {k: v for k, v in make(1, 99)[0].items() if k != "assigned_to"}
    (ROOT / "invalid_malformed.json").write_text('[{"customer_id": "C1", "subject": ', encoding="utf-8")
    (ROOT / "invalid_malformed.xml").write_text("<tickets><ticket><subject>oops</tickets>", encoding="utf-8")
    (ROOT / "invalid_missing_columns.csv").write_text("customer_id,subject\nC1,Hello\n", encoding="utf-8")
    (ROOT / "invalid_empty.csv").write_text("", encoding="utf-8")
    (ROOT / "invalid_not_array.json").write_text('"just a string"', encoding="utf-8")
    (ROOT / "invalid_xxe.xml").write_text(
        '<?xml version="1.0"?><!DOCTYPE t [<!ENTITY x SYSTEM "file:///etc/passwd">]>'
        "<tickets><ticket><subject>&x;</subject></ticket></tickets>", encoding="utf-8")
    bad = [
        dict(good, customer_email="not-an-email"),
        dict(good, subject=""),
        dict(good, description="short"),
        dict(good, category="nonsense"),
        dict(good, priority="asap"),
        dict(good, status="done"),
        dict(good, metadata={"source": "fax"}),
        dict(good, id="11111111-1111-1111-1111-111111111111"),
        dict(good, subject="x" * 201),
        {k: v for k, v in good.items() if k != "customer_name"},
    ]
    (ROOT / "invalid_records.json").write_text(json.dumps(bad, indent=2), encoding="utf-8")
    mixed = [good, dict(good, customer_email="bad"), dict(good, customer_id="CUST-MIXED-2")]
    (ROOT / "mixed_records.json").write_text(json.dumps(mixed, indent=2), encoding="utf-8")


if __name__ == "__main__":
    write_csv(ROOT / "sample_tickets.csv", make(50, 1))
    write_json(ROOT / "sample_tickets.json", make(20, 2))
    write_xml(ROOT / "sample_tickets.xml", make(30, 3))
    write_invalid()
    FIXTURES.mkdir(parents=True, exist_ok=True)
    for f in ROOT.iterdir():
        if f.suffix in {".csv", ".json", ".xml"}:
            shutil.copy(f, FIXTURES / f.name)
    print("done")

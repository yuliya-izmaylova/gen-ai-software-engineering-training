"""Benchmarks with generous thresholds so they are stable on CI laptops.

Run ``pytest tests/test_performance.py -s`` to print the measured timings.
"""
import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.classifier import classify

pytestmark = pytest.mark.performance


def timed(fn):
    start = time.perf_counter()
    result = fn()
    return result, time.perf_counter() - start


def test_import_1000_csv_records_under_5s(do_import):
    rows = ["customer_id,customer_email,customer_name,subject,description"]
    rows += ["C%d,u%d@example.com,User %d,Subject %d,Description number %d is long enough" % (i, i, i, i, i) for i in range(1000)]
    r, secs = timed(lambda: do_import("big.csv", "\n".join(rows).encode()))
    print("import 1000 csv: %.3fs" % secs)
    assert r.json()["successful"] == 1000 and secs < 5


def test_create_200_tickets_sequentially_under_5s(client, payload):
    _, secs = timed(lambda: [client.post("/tickets", json=payload()) for _ in range(200)])
    print("200 sequential creates: %.3fs" % secs)
    assert secs < 5


def test_100_concurrent_requests_under_5s(client, payload):
    client.post("/tickets", json=payload())
    with ThreadPoolExecutor(max_workers=20) as pool:
        codes, secs = timed(lambda: list(pool.map(lambda _: client.get("/tickets").status_code, range(100))))
    print("100 concurrent lists: %.3fs" % secs)
    assert set(codes) == {200} and secs < 5


def test_classifier_throughput_1000_under_2s():
    _, secs = timed(lambda: [classify("Refund", "I need a refund for the invoice, it is critical asap") for _ in range(1000)])
    print("1000 classifications: %.3fs" % secs)
    assert secs < 2


def test_filtered_list_over_2000_tickets_under_1s(client, do_import):
    records = [{"customer_id": "C%d" % i, "customer_email": "u%d@example.com" % i, "customer_name": "U",
                "subject": "S%d" % i, "description": "Some long enough description",
                "category": "bug_report" if i % 2 else "other"} for i in range(1000)]
    for _ in range(2):
        do_import("b.json", json.dumps(records).encode())
    r, secs = timed(lambda: client.get("/tickets", params={"category": "bug_report", "priority": "medium", "limit": 200}))
    print("filtered list of 2000: %.3fs" % secs)
    assert r.json()["total"] == 1000 and secs < 1

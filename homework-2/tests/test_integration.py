from concurrent.futures import ThreadPoolExecutor


def test_full_ticket_lifecycle(client, payload):
    created = client.post("/tickets", json=payload(subject="Cannot login", description="I can't access my account, password fails"),
                          params={"auto_classify": "true"}).json()
    tid = created["id"]
    assert created["category"] == "account_access" and created["priority"] == "urgent"

    assert client.put("/tickets/%s" % tid, json={"status": "in_progress", "assigned_to": "agent.ben"}).status_code == 200
    resolved = client.put("/tickets/%s" % tid, json={"status": "resolved"}).json()
    assert resolved["resolved_at"] is not None

    reopened = client.put("/tickets/%s" % tid, json={"status": "in_progress"}).json()
    assert reopened["resolved_at"] is None

    closed = client.put("/tickets/%s" % tid, json={"status": "closed"}).json()
    assert closed["resolved_at"] is not None
    assert client.delete("/tickets/%s" % tid).status_code == 204
    assert client.get("/tickets/%s" % tid).status_code == 404


def test_bulk_import_with_auto_classification(client, do_import, fixture_bytes):
    r = do_import("sample_tickets.csv", fixture_bytes("sample_tickets.csv"), params={"auto_classify": "true"})
    assert r.json()["successful"] == 50
    tickets = client.get("/tickets", params={"limit": 200}).json()["items"]
    assert all(t["classification"] for t in tickets)
    labelled = [t for t in tickets if t["manual_overrides"]]
    unlabelled = [t for t in tickets if not t["manual_overrides"]]
    assert (len(labelled), len(unlabelled)) == (25, 25)  # half the rows carry labels in the file
    # labels from the file survive; blank rows take the classifier's answer
    assert all(set(t["manual_overrides"]) == {"category", "priority"} for t in labelled)
    assert all(t["category"] == t["classification"]["category"] and t["priority"] == t["classification"]["priority"]
               for t in unlabelled)

    r = do_import("sample_tickets.csv", fixture_bytes("sample_tickets.csv"), params={"auto_classify": "true", "force": "true"})
    forced = [client.get("/tickets/%s" % i).json() for i in r.json()["created_ids"]]
    assert all(not t["manual_overrides"] and t["category"] == t["classification"]["category"] for t in forced)

    bare = [{"customer_id": "C", "customer_email": "a@example.com", "customer_name": "A",
             "subject": "Refund", "description": "please refund my invoice, it is urgent"}]
    import json
    r = do_import("b.json", json.dumps(bare).encode(), params={"auto_classify": "true"})
    t = client.get("/tickets/%s" % r.json()["created_ids"][0]).json()
    assert (t["category"], t["priority"]) == ("billing_question", "urgent")


def test_concurrent_creates_and_updates_are_consistent(client, payload):
    def create(i):
        return client.post("/tickets", json=payload(customer_id="C%d" % i)).status_code

    with ThreadPoolExecutor(max_workers=25) as pool:
        assert set(pool.map(create, range(40))) == {201}
    items = client.get("/tickets", params={"limit": 200}).json()
    assert items["total"] == 40 and len({t["id"] for t in items["items"]}) == 40

    target = items["items"][0]["id"]

    def bump(i):
        return client.put("/tickets/%s" % target, json={"tags": ["t%d" % i]}).status_code

    with ThreadPoolExecutor(max_workers=25) as pool:
        assert set(pool.map(bump, range(25))) == {200}
    assert len(client.get("/tickets/%s" % target).json()["tags"]) == 1  # last write wins, never a mix


def test_concurrent_mixed_operations(client, payload):
    ids = [client.post("/tickets", json=payload()).json()["id"] for _ in range(10)]

    def op(i):
        tid = ids[i % 10]
        if i % 3 == 0:
            return client.get("/tickets/%s" % tid).status_code
        if i % 3 == 1:
            return client.post("/tickets/%s/auto-classify" % tid).status_code
        return client.get("/tickets").status_code

    with ThreadPoolExecutor(max_workers=20) as pool:
        assert set(pool.map(op, range(60))) == {200}


def test_combined_category_and_priority_filtering(client, payload):
    combos = [("billing_question", "high"), ("billing_question", "low"), ("bug_report", "high"), ("billing_question", "high")]
    for c, p in combos:
        client.post("/tickets", json=payload(category=c, priority=p))
    r = client.get("/tickets", params={"category": "billing_question", "priority": "high"}).json()
    assert r["total"] == 2 and all(t["category"] == "billing_question" and t["priority"] == "high" for t in r["items"])
    assert client.get("/tickets", params={"category": "other", "priority": "urgent"}).json()["total"] == 0

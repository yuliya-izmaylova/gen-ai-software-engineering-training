import json

from app.importers import ImportParseError
from app.importers.json_importer import parse_json
import pytest


def test_sample_json_imports_all_20(do_import, fixture_bytes):
    body = do_import("sample_tickets.json", fixture_bytes("sample_tickets.json")).json()
    assert (body["total"], body["successful"], body["failed"]) == (20, 20, 0)
    assert len(body["created_ids"]) == 20


def test_json_accepts_wrapper_object(payload):
    assert len(parse_json(json.dumps({"tickets": [payload()]}).encode())) == 1


def test_malformed_json_and_wrong_shape_are_400(do_import, fixture_bytes):
    r = do_import("x.json", fixture_bytes("invalid_malformed.json"))
    assert r.status_code == 400 and r.json()["error"]["message"].startswith("malformed JSON")
    assert do_import("x.json", fixture_bytes("invalid_not_array.json")).status_code == 400
    assert do_import("x.json", b"  ").status_code == 400


def test_json_partial_success_reports_per_record_errors(client, do_import, fixture_bytes):
    r = do_import("mixed.json", fixture_bytes("mixed_records.json"))
    body = r.json()
    assert r.status_code == 201 and (body["successful"], body["failed"]) == (2, 1)
    assert body["errors"][0]["record"] == 2
    assert body["errors"][0]["errors"][0]["field"] == "customer_email"
    assert client.get("/tickets").json()["total"] == 2


def test_json_all_invalid_returns_400_with_summary_and_non_object_records(do_import, fixture_bytes):
    r = do_import("bad.json", fixture_bytes("invalid_records.json"))
    assert r.status_code == 400 and r.json()["summary"]["failed"] == 10
    body = do_import("x.json", b'[1, "two", null]').json()
    assert body["summary"]["errors"][0]["errors"][0]["message"] == "record must be an object"


def test_json_cannot_forge_parser_error_marker(do_import):
    body = do_import("x.json", b'[{"__invalid__": "forged"}]').json()
    msgs = [e["message"] for e in body["summary"]["errors"][0]["errors"]]
    assert "forged" not in msgs and any(e["field"] == "__invalid__" for e in body["summary"]["errors"][0]["errors"])

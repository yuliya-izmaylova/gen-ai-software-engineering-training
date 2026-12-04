import pytest

from app.importers import ImportParseError
from app.importers.csv_importer import parse_csv

HEADER = "customer_id,customer_email,customer_name,subject,description\n"
ROW = 'C1,a@example.com,Ann,Hi,"A long description, with comma"\n'


def test_sample_csv_imports_all_50(client, do_import, fixture_bytes):
    r = do_import("sample_tickets.csv", fixture_bytes("sample_tickets.csv"))
    assert r.status_code == 201
    assert (r.json()["total"], r.json()["successful"], r.json()["failed"]) == (50, 50, 0)
    assert client.get("/tickets", params={"limit": 200}).json()["total"] == 50


def test_csv_maps_tags_metadata_and_quoted_commas():
    raw = (HEADER.strip() + ",tags,metadata.source,metadata.device_type\n"
           'C1,a@example.com,Ann,Hi,"Long, quoted description",vip; login ,chat,mobile\n').encode()
    rec = parse_csv(raw)[0]
    assert rec["description"] == "Long, quoted description"
    assert rec["tags"] == ["vip", "login"]
    assert rec["metadata"] == {"source": "chat", "device_type": "mobile"}


def test_csv_missing_required_columns_is_400(do_import, fixture_bytes):
    r = do_import("x.csv", fixture_bytes("invalid_missing_columns.csv"))
    assert r.status_code == 400 and "customer_email" in r.json()["error"]["message"]


def test_csv_empty_and_header_only_files_rejected(do_import):
    assert do_import("x.csv", b"").status_code == 400
    assert do_import("x.csv", HEADER.encode()).json()["error"]["message"] == "file contains no records"


def test_csv_row_with_wrong_cell_count_fails_only_that_row(do_import):
    data = (HEADER + ROW + "C2,b@example.com\n" + "C3,c@example.com,Cy,Sub,desc,extra\n").encode()
    body = do_import("x.csv", data).json()
    assert (body["total"], body["successful"], body["failed"]) == (3, 1, 2)
    assert {e["record"] for e in body["errors"]} == {2, 3}


def test_csv_bad_encoding_and_utf8_bom():
    with pytest.raises(ImportParseError):
        parse_csv(b"\xff\xfe\x00bad")
    assert parse_csv(b"\xef\xbb\xbf" + (HEADER + ROW).encode())[0]["customer_id"] == "C1"


def test_csv_duplicate_header_is_rejected(do_import):
    r = do_import("x.csv", (HEADER.strip() + ",subject\n" + ROW.strip() + ",Second\n").encode())
    assert r.status_code == 400 and "duplicate column" in r.json()["error"]["message"]

import pytest

from app.importers import ImportParseError
from app.importers.xml_importer import parse_xml


def test_sample_xml_imports_all_30(do_import, fixture_bytes):
    body = do_import("sample_tickets.xml", fixture_bytes("sample_tickets.xml")).json()
    assert (body["total"], body["successful"], body["failed"]) == (30, 30, 0)


def test_xml_maps_tags_metadata_and_entities():
    raw = (b"<tickets><ticket><customer_id>C1</customer_id><subject>A &amp; B</subject>"
           b"<tags><tag>vip</tag><tag>ui</tag></tags><metadata><source>email</source></metadata></ticket></tickets>")
    rec = parse_xml(raw)[0]
    assert rec["subject"] == "A & B" and rec["tags"] == ["vip", "ui"] and rec["metadata"] == {"source": "email"}


def test_malformed_xml_is_400(do_import, fixture_bytes):
    r = do_import("x.xml", fixture_bytes("invalid_malformed.xml"))
    assert r.status_code == 400 and r.json()["error"]["message"].startswith("malformed XML")


def test_xxe_and_entity_expansion_are_blocked(do_import, fixture_bytes):
    r = do_import("x.xml", fixture_bytes("invalid_xxe.xml"))
    assert r.status_code == 400 and "not allowed" in r.json()["error"]["message"]
    assert "root:" not in r.text
    bomb = b'<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]><tickets>&b;</tickets>'
    with pytest.raises(ImportParseError):
        parse_xml(bomb)


def test_xml_nested_unknown_element_and_single_ticket_root(do_import):
    xml = b"<ticket><customer_id><x>1</x></customer_id></ticket>"
    assert len(parse_xml(xml)) == 1
    body = do_import("x.xml", xml).json()
    assert body["summary"]["failed"] == 1
    with pytest.raises(ImportParseError):
        parse_xml(b"<tickets></tickets>")


def test_xml_declared_encoding_is_honoured():
    raw = '<?xml version="1.0" encoding="ISO-8859-1"?><tickets><ticket><customer_name>José</customer_name></ticket></tickets>'.encode("iso-8859-1")
    assert parse_xml(raw)[0]["customer_name"] == "José"


def test_xml_duplicate_and_nested_elements_are_reported_not_dropped(do_import):
    dup = b"<tickets><ticket><category>other</category><category>bug_report</category></ticket></tickets>"
    nested_meta = b"<tickets><ticket><metadata><source><x/></source></metadata></ticket></tickets>"
    nested_tag = b"<tickets><ticket><tags><tag><b>x</b></tag></tags></ticket></tickets>"
    assert "duplicate" in parse_xml(dup)[0].reason
    assert "metadata" in parse_xml(nested_meta)[0].reason
    assert "text-only" in parse_xml(nested_tag)[0].reason
    assert do_import("x.xml", dup).status_code == 400


def test_xml_duplicate_with_empty_first_copy_and_foreign_tags_child_are_invalid():
    dup = b"<tickets><ticket><assigned_to></assigned_to><assigned_to>bob</assigned_to></ticket></tickets>"
    foreign = b"<tickets><ticket><tags><foo>bar</foo></tags></ticket></tickets>"
    assert "duplicate" in parse_xml(dup)[0].reason
    assert "tags" in parse_xml(foreign)[0].reason

"""JSON importer: a top-level array of tickets, or {"tickets": [...]}."""
import json

from . import ImportParseError, RawRecords, check_count, decode


def parse_json(data: bytes) -> RawRecords:
    text = decode(data)
    if not text.strip():
        raise ImportParseError("file is empty")
    try:
        doc = json.loads(text)
    except (json.JSONDecodeError, RecursionError) as exc:
        raise ImportParseError("malformed JSON: %s" % exc)
    if isinstance(doc, dict) and isinstance(doc.get("tickets"), list):
        doc = doc["tickets"]
    if not isinstance(doc, list):
        raise ImportParseError('expected a JSON array of tickets or an object with a "tickets" array')
    return check_count(doc)

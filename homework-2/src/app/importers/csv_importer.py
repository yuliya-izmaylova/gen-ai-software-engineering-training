"""CSV importer.

Header columns: customer_id, customer_email, customer_name, subject,
description (required) plus optional category, priority, status, assigned_to,
tags (``;`` separated), metadata.source, metadata.browser,
metadata.device_type.
"""
import csv
import io
from typing import Any, Dict

from . import ImportParseError, InvalidRecord, RawRecords, check_count, decode

REQUIRED = ["customer_id", "customer_email", "customer_name", "subject", "description"]


def parse_csv(data: bytes) -> RawRecords:
    text = decode(data)
    if not text.strip():
        raise ImportParseError("file is empty")
    reader = csv.DictReader(io.StringIO(text, newline=""), strict=True)
    try:
        header = [h.strip() for h in (reader.fieldnames or [])]
        reader.fieldnames = header
        dupes = sorted({h for h in header if header.count(h) > 1})
        if dupes:
            raise ImportParseError("duplicate column(s): %s" % ", ".join(dupes))
        missing = [c for c in REQUIRED if c not in header]
        if missing:
            raise ImportParseError("missing required column(s): %s" % ", ".join(missing))
        records = []
        for row in reader:
            records.append(_row_to_record(row))
    except csv.Error as exc:
        raise ImportParseError("malformed CSV: %s" % exc)
    return check_count(records)


def _row_to_record(row: Dict[Any, Any]) -> Any:
    if None in row:  # more cells than header columns
        return InvalidRecord("row has more columns than the header")
    record: Dict[str, Any] = {}
    metadata: Dict[str, Any] = {}
    for key, value in row.items():
        if value is None:  # fewer cells than header columns
            return InvalidRecord("row has fewer columns than the header")
        value = value.strip()
        if key.startswith("metadata."):
            if value:
                metadata[key[len("metadata."):]] = value
        elif key == "tags":
            record["tags"] = [t.strip() for t in value.split(";") if t.strip()]
        elif value or key in REQUIRED:
            # blank optional cells mean "not provided"; blank required cells
            # are kept so validation reports them
            record[key] = value
    if metadata:
        record["metadata"] = metadata
    return record

"""File parsers for bulk import. Each returns a list of raw record dicts.

Parsers only deal with *structure*; field validation is done by the
``TicketCreate`` model so all three formats share exactly the same rules.
"""
from typing import Any, Callable, Dict, List

from ..config import MAX_IMPORT_RECORDS


class ImportParseError(ValueError):
    """The file as a whole cannot be used (malformed, empty, too large...)."""


class InvalidRecord:
    """Marker a parser returns in place of a record it could not build."""

    def __init__(self, reason: str) -> None:
        self.reason = reason


RawRecords = List[Any]


def decode(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ImportParseError("file is not valid UTF-8 text")


def check_count(records: RawRecords) -> RawRecords:
    if not records:
        raise ImportParseError("file contains no records")
    if len(records) > MAX_IMPORT_RECORDS:
        raise ImportParseError(
            "file contains %d records; the limit is %d" % (len(records), MAX_IMPORT_RECORDS)
        )
    return records


def get_parser(fmt: str) -> Callable[[bytes], RawRecords]:
    from .csv_importer import parse_csv
    from .json_importer import parse_json
    from .xml_importer import parse_xml

    parsers: Dict[str, Callable[[bytes], RawRecords]] = {"csv": parse_csv, "json": parse_json, "xml": parse_xml}
    try:
        return parsers[fmt]
    except KeyError:
        raise ImportParseError("unsupported format %r; use csv, json or xml" % fmt)

"""XML importer (hardened against XXE / entity-expansion by defusedxml).

<tickets>
  <ticket>
    <customer_id>..</customer_id> ... <tags><tag>a</tag></tags>
    <metadata><source>web_form</source></metadata>
  </ticket>
</tickets>
"""
from typing import Any, Dict
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from . import ImportParseError, InvalidRecord, RawRecords, check_count

REQUIRED = ("customer_id", "customer_email", "customer_name", "subject", "description")


def parse_xml(data: bytes) -> RawRecords:
    if not data.strip():
        raise ImportParseError("file is empty")
    try:
        # raw bytes: the parser honours the encoding declared in the XML prolog
        root = fromstring(data, forbid_dtd=True)
    except DefusedXmlException:
        raise ImportParseError("XML DTDs and entities are not allowed")
    except ParseError as exc:
        raise ImportParseError("malformed XML: %s" % exc)
    tickets = [root] if root.tag == "ticket" else list(root.findall("ticket"))
    return check_count([_ticket_to_record(t) for t in tickets])


def _text(el: Element) -> str:
    return (el.text or "").strip()


def _ticket_to_record(ticket: Element) -> Any:
    record: Dict[str, Any] = {}
    seen = set()
    for child in ticket:
        name = child.tag
        if name in seen:
            return InvalidRecord("duplicate element <%s>" % name)
        seen.add(name)
        if name == "tags":
            if any(t.tag != "tag" or len(t) for t in child):
                return InvalidRecord("<tags> may only contain text-only <tag> elements")
            record["tags"] = [_text(t) for t in child if _text(t)]
        elif name == "metadata":
            meta: Dict[str, Any] = {}
            for m in child:
                if len(m) or m.tag in meta:
                    return InvalidRecord("invalid or duplicate element <%s> in <metadata>" % m.tag)
                meta[m.tag] = _text(m)
            record["metadata"] = {k: v for k, v in meta.items() if v}
        elif len(child):
            return InvalidRecord("unexpected nested element in <%s>" % name)
        else:
            value = _text(child)
            if value or name in REQUIRED:
                record[name] = value
    return record

import pytest
from pydantic import ValidationError

from app.models import Category, Metadata, TicketCreate, TicketUpdate

BASE = dict(
    customer_id="C1",
    customer_email="a@example.com",
    customer_name="A",
    subject="Hello",
    description="A long enough description",
)


def make(**kw):
    return TicketCreate(**{**BASE, **kw})


def test_valid_ticket_uses_defaults():
    t = make()
    assert t.category == Category.other and t.priority.value == "medium" and t.status.value == "new"
    assert t.tags == [] and t.metadata.source is None


@pytest.mark.parametrize("email", ["plain", "a@", "@example.com", "a b@example.com", "a@" + "b" * 260 + ".com"])
def test_invalid_emails_rejected(email):
    with pytest.raises(ValidationError):
        make(customer_email=email)


def test_subject_length_bounds():
    assert make(subject="x").subject == "x"
    assert len(make(subject="x" * 200).subject) == 200
    for bad in ("", "   ", "x" * 201):
        with pytest.raises(ValidationError):
            make(subject=bad)


def test_description_length_bounds():
    make(description="x" * 10)
    make(description="x" * 2000)
    for bad in ("x" * 9, "x" * 2001):
        with pytest.raises(ValidationError):
            make(description=bad)


@pytest.mark.parametrize("field,value", [("category", "x"), ("priority", "x"), ("status", "x")])
def test_enum_fields_validated(field, value):
    with pytest.raises(ValidationError):
        make(**{field: value})


def test_metadata_enums_and_unknown_keys():
    assert Metadata(source="chat", device_type="tablet").source.value == "chat"
    with pytest.raises(ValidationError):
        Metadata(source="fax")
    with pytest.raises(ValidationError):
        Metadata(device_type="watch")
    with pytest.raises(ValidationError):
        Metadata(__proto__="x")


def test_server_controlled_fields_cannot_be_set():
    for field in ("id", "created_at", "updated_at", "resolved_at", "manual_overrides", "classification"):
        with pytest.raises(ValidationError):
            make(**{field: "x"})


def test_tags_limits_and_whitespace_trimmed():
    assert make(tags=["  vip  "]).tags == ["vip"]
    with pytest.raises(ValidationError):
        make(tags=["t"] * 21)
    with pytest.raises(ValidationError):
        make(tags=["x" * 51])
    with pytest.raises(ValidationError):
        make(tags=[""])


def test_update_model_rules():
    assert TicketUpdate(assigned_to=None).model_fields_set == {"assigned_to"}
    with pytest.raises(ValidationError):
        TicketUpdate()
    with pytest.raises(ValidationError):
        TicketUpdate(status=None)
    with pytest.raises(ValidationError):
        TicketUpdate(customer_email="bad")

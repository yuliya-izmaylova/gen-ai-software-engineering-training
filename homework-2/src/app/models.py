"""Domain and API models (Pydantic v2)."""
import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)
from typing_extensions import Annotated

from .config import MAX_TAGS


class Category(str, Enum):
    account_access = "account_access"
    technical_issue = "technical_issue"
    billing_question = "billing_question"
    feature_request = "feature_request"
    bug_report = "bug_report"
    other = "other"


class Priority(str, Enum):
    urgent = "urgent"
    high = "high"
    medium = "medium"
    low = "low"


class Status(str, Enum):
    new = "new"
    in_progress = "in_progress"
    waiting_customer = "waiting_customer"
    resolved = "resolved"
    closed = "closed"


class Source(str, Enum):
    web_form = "web_form"
    email = "email"
    api = "api"
    chat = "chat"
    phone = "phone"


class DeviceType(str, Enum):
    desktop = "desktop"
    mobile = "mobile"
    tablet = "tablet"


Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]

def strip_str(value: Any) -> Any:
    """Normalise insignificant whitespace before validation; non-strings pass through."""
    return value.strip() if isinstance(value, str) else value


# Keys that could be abused for prototype pollution if a client re-serialises
# our data in JS. We refuse them everywhere via ``extra="forbid"``.
_STRICT = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Metadata(BaseModel):
    model_config = _STRICT

    source: Optional[Source] = None
    browser: Optional[str] = Field(default=None, max_length=200)
    device_type: Optional[DeviceType] = None

    # Enums are matched after trimming (" email " == "email"); validation stays strict.
    _trim_enums = field_validator("source", "device_type", mode="before")(strip_str)


def _check_email_length(value: str) -> str:
    if len(value) > 254:
        raise ValueError("email must be at most 254 characters")
    return value


class TicketCreate(BaseModel):
    """Payload for POST /tickets and every record of a bulk import.

    Server-controlled fields (id, timestamps, resolved_at) are rejected by
    ``extra="forbid"`` to prevent mass assignment.
    """

    model_config = _STRICT

    customer_id: ShortText
    customer_email: EmailStr
    customer_name: ShortText
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]
    category: Category = Category.other
    priority: Priority = Priority.medium
    status: Status = Status.new
    assigned_to: Optional[ShortText] = None
    tags: List[Tag] = Field(default_factory=list, max_length=MAX_TAGS)
    metadata: Metadata = Field(default_factory=Metadata)

    _email_len = field_validator("customer_email")(_check_email_length)
    _trim_enums = field_validator("category", "priority", "status", mode="before")(strip_str)


class TicketUpdate(BaseModel):
    """Payload for PUT /tickets/{id}. Only supplied fields change.

    ``assigned_to`` may be explicitly null to un-assign; every other field
    rejects null.
    """

    model_config = _STRICT

    customer_id: Optional[ShortText] = None
    customer_email: Optional[EmailStr] = None
    customer_name: Optional[ShortText] = None
    subject: Optional[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]] = None
    description: Optional[
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]
    ] = None
    category: Optional[Category] = None
    priority: Optional[Priority] = None
    status: Optional[Status] = None
    assigned_to: Optional[ShortText] = None
    tags: Optional[List[Tag]] = Field(default=None, max_length=MAX_TAGS)
    metadata: Optional[Metadata] = None

    _email_len = field_validator("customer_email")(
        lambda v: v if v is None else _check_email_length(v)
    )
    _trim_enums = field_validator("category", "priority", "status", mode="before")(strip_str)

    @model_validator(mode="after")
    def _no_nulls_or_empty(self) -> "TicketUpdate":
        if not self.model_fields_set:
            raise ValueError("at least one field must be provided")
        for name in self.model_fields_set:
            if name != "assigned_to" and getattr(self, name) is None:
                raise ValueError("%s must not be null" % name)
        return self


class Classification(BaseModel):
    category: Category
    priority: Priority
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str
    keywords_found: List[str]
    classified_at: datetime


class Ticket(BaseModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4)
    customer_id: str
    customer_email: str
    customer_name: str
    subject: str
    description: str
    category: Category = Category.other
    priority: Priority = Priority.medium
    status: Status = Status.new
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None
    assigned_to: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    metadata: Metadata = Field(default_factory=Metadata)
    # Fields a human set by hand; auto-classification will not overwrite them.
    manual_overrides: List[str] = Field(default_factory=list)
    classification: Optional[Classification] = None


class ClassificationResponse(BaseModel):
    ticket_id: uuid.UUID
    category: Category
    priority: Priority
    confidence: float
    reasoning: str
    keywords_found: List[str]
    applied_fields: List[str]
    skipped_fields: List[str]


class ImportError_(BaseModel):
    record: int = Field(description="1-based position of the record in the file")
    errors: List[Dict[str, Any]]


class ImportSummary(BaseModel):
    format: str
    total: int
    successful: int
    failed: int
    errors: List[ImportError_]
    created_ids: List[uuid.UUID]


class TicketList(BaseModel):
    items: List[Ticket]
    total: int
    limit: int
    offset: int


def utcnow() -> datetime:
    return datetime.now(timezone.utc)

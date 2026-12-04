"""Business logic: create/update rules, classification, bulk import."""
import logging
from typing import Any, Dict, List, Optional, Union
from uuid import UUID

from pydantic import ValidationError

from . import classifier
from .importers import InvalidRecord, get_parser
from .models import (
    Classification,
    ClassificationResponse,
    ImportError_,
    ImportSummary,
    Status,
    Ticket,
    TicketCreate,
    TicketUpdate,
    utcnow,
)
from .repository import TicketRepository

# Every classification decision is logged here (ids and labels only - no PII).
decision_log = logging.getLogger("tickets.classification")
audit_log = logging.getLogger("tickets.audit")

_CLOSED = (Status.resolved, Status.closed)
_FIELDS_CLASSIFIED = ("category", "priority")


def format_errors(exc: ValidationError) -> List[Dict[str, Any]]:
    return [
        {"field": ".".join(str(p) for p in e["loc"]) or "body", "message": e["msg"]}
        for e in exc.errors(include_url=False, include_context=False, include_input=False)
    ]


def _sync_resolved_at(ticket: Ticket) -> None:
    if ticket.status in _CLOSED:
        if ticket.resolved_at is None:
            ticket.resolved_at = utcnow()
    else:
        ticket.resolved_at = None


class TicketService:
    def __init__(self, repo: TicketRepository) -> None:
        self.repo = repo

    # ---- CRUD -----------------------------------------------------------
    def create(self, data: TicketCreate, auto_classify: bool = False, force: bool = False) -> Ticket:
        now = utcnow()
        ticket = Ticket(created_at=now, updated_at=now, **data.model_dump())
        # Values the caller set explicitly are respected by later auto-classification.
        # ``force`` (with auto_classify) ignores them and classifies everything.
        ticket.manual_overrides = [] if (force and auto_classify) else [
            f for f in _FIELDS_CLASSIFIED if f in data.model_fields_set
        ]
        _sync_resolved_at(ticket)
        self.repo.add(ticket)
        audit_log.info("ticket created id=%s", ticket.id)
        if auto_classify:
            self.classify(ticket.id)
            ticket = self.repo.get(ticket.id)  # type: ignore[assignment]
        return ticket

    def update(self, ticket_id: UUID, data: TicketUpdate) -> Optional[Ticket]:
        changes = {name: getattr(data, name) for name in data.model_fields_set}

        def apply(t: Ticket) -> None:
            for name in _FIELDS_CLASSIFIED:
                if name in changes and changes[name] != getattr(t, name) and name not in t.manual_overrides:
                    t.manual_overrides.append(name)
            for name, value in changes.items():
                setattr(t, name, value)
            _sync_resolved_at(t)
            t.updated_at = utcnow()

        ticket = self.repo.mutate(ticket_id, apply)
        if ticket:
            audit_log.info("ticket updated id=%s fields=%s", ticket_id, sorted(changes))
        return ticket

    def delete(self, ticket_id: UUID) -> bool:
        deleted = self.repo.delete(ticket_id)
        if deleted:
            audit_log.info("ticket deleted id=%s", ticket_id)
        return deleted

    # ---- classification ---------------------------------------------------
    def classify(self, ticket_id: UUID, force: bool = False) -> Optional[ClassificationResponse]:
        outcome: Dict[str, Any] = {}

        def apply(t: Ticket) -> None:
            result = classifier.classify(t.subject, t.description)
            if force:
                t.manual_overrides = []
            applied, skipped = [], []
            for name in _FIELDS_CLASSIFIED:
                if name in t.manual_overrides:
                    skipped.append(name)
                else:
                    setattr(t, name, getattr(result, name))
                    applied.append(name)
            t.classification = Classification(
                category=result.category,
                priority=result.priority,
                confidence=result.confidence,
                reasoning=result.reasoning,
                keywords_found=result.keywords_found,
                classified_at=utcnow(),
            )
            t.updated_at = utcnow()
            outcome.update(result=result, applied=applied, skipped=skipped)

        if self.repo.mutate(ticket_id, apply) is None:
            return None
        result = outcome["result"]
        decision_log.info(
            "ticket=%s category=%s priority=%s confidence=%.2f applied=%s skipped=%s keywords=%s",
            ticket_id, result.category.value, result.priority.value, result.confidence,
            outcome["applied"], outcome["skipped"], result.keywords_found,
        )
        return ClassificationResponse(
            ticket_id=ticket_id,
            category=result.category,
            priority=result.priority,
            confidence=result.confidence,
            reasoning=result.reasoning,
            keywords_found=result.keywords_found,
            applied_fields=outcome["applied"],
            skipped_fields=outcome["skipped"],
        )

    # ---- bulk import ------------------------------------------------------
    def import_records(self, fmt: str, raw: bytes, auto_classify: bool = False, force: bool = False) -> ImportSummary:
        """Parse + validate every record. Raises ImportParseError for a bad file."""
        records = get_parser(fmt)(raw)
        errors: List[ImportError_] = []
        created: List[UUID] = []
        for position, record in enumerate(records, start=1):
            parsed = self._validate(record)
            if isinstance(parsed, list):
                errors.append(ImportError_(record=position, errors=parsed))
                continue
            created.append(self.create(parsed, auto_classify=auto_classify, force=force).id)
        return ImportSummary(
            format=fmt,
            total=len(records),
            successful=len(created),
            failed=len(errors),
            errors=errors,
            created_ids=created,
        )

    @staticmethod
    def _validate(record: Any) -> Union[List[Dict[str, Any]], TicketCreate]:
        if isinstance(record, InvalidRecord):
            return [{"field": "body", "message": record.reason}]
        if not isinstance(record, dict):
            return [{"field": "body", "message": "record must be an object"}]
        try:
            return TicketCreate.model_validate(record)
        except ValidationError as exc:
            return format_errors(exc)

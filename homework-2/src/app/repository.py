"""Thread-safe in-memory ticket store.

All reads return deep copies and all writes go through ``mutate`` so a ticket
is never observed half-updated, even with many concurrent requests.
"""
import threading
from typing import Callable, Dict, List, Optional, Tuple
from uuid import UUID

from .models import Category, Priority, Status, Ticket


class TicketRepository:
    def __init__(self) -> None:
        self._items: Dict[UUID, Ticket] = {}
        self._lock = threading.RLock()

    def add(self, ticket: Ticket) -> Ticket:
        with self._lock:
            self._items[ticket.id] = ticket.model_copy(deep=True)
        return ticket

    def get(self, ticket_id: UUID) -> Optional[Ticket]:
        with self._lock:
            item = self._items.get(ticket_id)
            return item.model_copy(deep=True) if item else None

    def mutate(self, ticket_id: UUID, fn: Callable[[Ticket], None]) -> Optional[Ticket]:
        """Apply ``fn`` to a copy and commit it atomically. None if missing."""
        with self._lock:
            current = self._items.get(ticket_id)
            if current is None:
                return None
            draft = current.model_copy(deep=True)
            fn(draft)  # if fn raises, nothing is stored
            self._items[ticket_id] = draft
            return draft.model_copy(deep=True)

    def delete(self, ticket_id: UUID) -> bool:
        with self._lock:
            return self._items.pop(ticket_id, None) is not None

    def list(
        self,
        category: Optional[Category] = None,
        priority: Optional[Priority] = None,
        status: Optional[Status] = None,
        assigned_to: Optional[str] = None,
        tag: Optional[str] = None,
        q: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Ticket], int]:
        with self._lock:
            snapshot = list(self._items.values())
        needle = q.lower() if q else None
        out = []
        for t in reversed(snapshot):  # newest first
            if category and t.category != category:
                continue
            if priority and t.priority != priority:
                continue
            if status and t.status != status:
                continue
            if assigned_to and t.assigned_to != assigned_to:
                continue
            if tag and tag not in t.tags:
                continue
            if needle and needle not in t.subject.lower() and needle not in t.description.lower():
                continue
            out.append(t)
        return [t.model_copy(deep=True) for t in out[offset : offset + limit]], len(out)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()

    def __len__(self) -> int:
        with self._lock:
            return len(self._items)

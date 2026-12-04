"""FastAPI application factory and routes."""
import logging
from pathlib import Path
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, FastAPI, File, Form, Query, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BeforeValidator
from typing_extensions import Annotated
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MAX_UPLOAD_BYTES
from .importers import ImportParseError
from .models import (
    Category,
    ClassificationResponse,
    ImportSummary,
    Priority,
    Status,
    Ticket,
    TicketCreate,
    TicketList,
    TicketUpdate,
)
from .repository import TicketRepository
from .service import TicketService

logger = logging.getLogger("tickets")
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
_IMPORT_EXTENSIONS = {".csv": "csv", ".json": "json", ".xml": "xml"}
_NO_CSP_PREFIXES = ("/docs", "/redoc", "/openapi.json")


def _filter_value(value):
    """Trim a list-filter value; whitespace-only means "no filter"."""
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def _search_value(value):
    value = _filter_value(value)
    if value is not None and len(value) > 200:
        raise ValueError("search text must be at most 200 characters")
    return value


# Filters are trimmed at the boundary, then validated strictly (e.g. enum membership).
_Trim = BeforeValidator(_filter_value)

_MULTIPART_OVERHEAD = 1024  # allowance for multipart boundaries/headers on top of the file


def _harden(request: Request, response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if not request.url.path.startswith(_NO_CSP_PREFIXES):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'"
        )
    return response


def error_body(code: str, message: str, details: Optional[list] = None) -> dict:
    body = {"error": {"code": code, "message": message}}
    if details:
        body["error"]["details"] = details
    return body


def _not_found(what: str = "ticket") -> JSONResponse:
    return JSONResponse(status_code=404, content=error_body("not_found", "%s not found" % what))


def _detect_format(filename: Optional[str], explicit: Optional[str]) -> str:
    if explicit and explicit.strip():
        return explicit.strip().lower()
    suffix = Path(filename or "").suffix.lower()
    if suffix not in _IMPORT_EXTENSIONS:
        raise ImportParseError("cannot detect format: use a .csv, .json or .xml file name")
    return _IMPORT_EXTENSIONS[suffix]


def build_router(service: TicketService) -> APIRouter:
    router = APIRouter()

    @router.post("/tickets", response_model=Ticket, status_code=201, tags=["tickets"])
    def create_ticket(
        data: TicketCreate,
        response: Response,
        auto_classify: bool = Query(False, description="Classify immediately after creation"),
        force: bool = Query(False, description="With auto_classify: also overwrite category/priority you sent"),
    ):
        ticket = service.create(data, auto_classify=auto_classify, force=force)
        response.headers["Location"] = "/tickets/%s" % ticket.id
        return ticket

    @router.post("/tickets/import", response_model=ImportSummary, status_code=201, tags=["import"])
    def import_tickets(
        file: UploadFile = File(...),
        fmt_override: Optional[str] = Form(None, alias="format", description="csv | json | xml (default: from file extension)"),
        auto_classify: bool = Query(False),
        force: bool = Query(False, description="With auto_classify: ignore category/priority given in the file"),
    ):
        try:
            fmt = _detect_format(file.filename, fmt_override)
            raw = file.file.read(MAX_UPLOAD_BYTES + 1)
            if len(raw) > MAX_UPLOAD_BYTES:
                return JSONResponse(
                    status_code=413,
                    content=error_body("file_too_large", "file exceeds %d bytes" % MAX_UPLOAD_BYTES),
                )
            summary = service.import_records(fmt, raw, auto_classify=auto_classify, force=force)
        except ImportParseError as exc:
            return JSONResponse(status_code=400, content=error_body("invalid_file", str(exc)))
        if summary.successful == 0:
            return JSONResponse(
                status_code=400,
                content={**error_body("no_valid_records", "no record could be imported"),
                         "summary": summary.model_dump(mode="json")},
            )
        return summary

    @router.get("/tickets", response_model=TicketList, tags=["tickets"])
    def list_tickets(
        category: Annotated[Optional[Category], _Trim] = None,
        priority: Annotated[Optional[Priority], _Trim] = None,
        status: Annotated[Optional[Status], _Trim] = None,
        assigned_to: Annotated[Optional[str], _Trim] = None,
        tag: Annotated[Optional[str], _Trim] = None,
        q: Annotated[Optional[str], BeforeValidator(_search_value), Query(description="Search subject/description (max 200 chars)")] = None,
        limit: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
        offset: int = Query(0, ge=0),
    ):
        items, total = service.repo.list(
            category=category, priority=priority, status=status,
            assigned_to=assigned_to, tag=tag, q=q, limit=limit, offset=offset,
        )
        return TicketList(items=items, total=total, limit=limit, offset=offset)

    @router.get("/tickets/{ticket_id}", response_model=Ticket, tags=["tickets"])
    def get_ticket(ticket_id: UUID):
        ticket = service.repo.get(ticket_id)
        return ticket or _not_found()

    @router.put("/tickets/{ticket_id}", response_model=Ticket, tags=["tickets"])
    def update_ticket(ticket_id: UUID, data: TicketUpdate):
        ticket = service.update(ticket_id, data)
        return ticket or _not_found()

    @router.delete("/tickets/{ticket_id}", status_code=204, tags=["tickets"])
    def delete_ticket(ticket_id: UUID):
        if not service.delete(ticket_id):
            return _not_found()
        return Response(status_code=204)

    @router.post("/tickets/{ticket_id}/auto-classify", response_model=ClassificationResponse, tags=["classification"])
    def auto_classify(
        ticket_id: UUID,
        force: bool = Query(False, description="Also overwrite manually set category/priority"),
    ):
        result = service.classify(ticket_id, force=force)
        return result or _not_found()

    return router


def create_app(repo: Optional[TicketRepository] = None) -> FastAPI:
    app = FastAPI(title="Support Ticket API", version="1.0.0")
    service = TicketService(repo or TicketRepository())
    app.state.service = service
    app.include_router(build_router(service))

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        details = [
            {"field": ".".join(str(p) for p in e["loc"] if p != "body") or "body", "message": e["msg"]}
            for e in exc.errors()
        ]
        return JSONResponse(status_code=400, content=error_body("validation_error", "request validation failed", details))

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException):
        code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
        return JSONResponse(status_code=exc.status_code, content=error_body(code, str(exc.detail)))

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception):
        logger.exception("unhandled error")  # details stay in the server log
        # ServerErrorMiddleware sits outside the middleware below, so add headers here too.
        return _harden(request, JSONResponse(status_code=500, content=error_body("internal_error", "internal server error")))

    @app.middleware("http")
    async def _guard_and_harden(request: Request, call_next):
        # Reject oversized uploads from the declared length *before* the body is parsed/spooled.
        if request.method == "POST" and request.url.path == "/tickets/import":
            declared = request.headers.get("content-length", "")
            if not declared.isdigit():  # chunked uploads would bypass the early size check
                return _harden(request, JSONResponse(
                    status_code=411, content=error_body("length_required", "Content-Length header is required")))
            if declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES + _MULTIPART_OVERHEAD:
                return _harden(request, JSONResponse(
                    status_code=413,
                    content=error_body("file_too_large", "file exceeds %d bytes" % MAX_UPLOAD_BYTES)))
        return _harden(request, await call_next(request))

    if STATIC_DIR.is_dir():
        app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="ui")
    return app


app = create_app()

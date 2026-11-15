"""Scan history and assessment endpoints (docs/API.md)."""

import sqlite3

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Path,
    Query,
    Response,
    UploadFile,
    status,
)

from typing import get_args

from app.config import Settings, get_settings
from app.db import delete_scan, get_scan, list_scans, save_scan
from app.dependencies import get_db
from app.errors import InvalidRequestError, NotFoundError
from app.schemas import Produce, Scan, ScanHistoryResponse
from app.services.images import read_image_stream, validate_image
from app.services.inference import run_inference

router = APIRouter(prefix="/api/v1/scans", tags=["Scans"])


@router.post(
    "",
    response_model=Scan,
    status_code=status.HTTP_200_OK,
    summary="Upload produce photo for assessment",
    responses={
        200: {"description": "Saved scan assessment object."},
        413: {"description": "Image exceeds 10 MiB or 20M pixels."},
        415: {"description": "Unsupported format; only JPEG and PNG are accepted."},
        422: {"description": "Corrupt image or invalid form parameters."},
        503: {"description": "Model service is unavailable."},
    },
)
async def create_scan(
    image: UploadFile = File(
        ...,
        description="Required JPEG or PNG image file (max 10 MiB, max 20M pixels).",
    ),
    expected_produce: str | None = Form(
        default=None,
        description="Optional produce hint, e.g. 'banana' or 'apple'.",
    ),
    settings: Settings = Depends(get_settings),
    conn: sqlite3.Connection = Depends(get_db),
) -> Scan:
    """Analyze an uploaded produce photo and persist the resulting scan record."""
    if expected_produce is not None and expected_produce not in get_args(Produce):
        supported = ", ".join(repr(p) for p in get_args(Produce))
        raise InvalidRequestError(f"expected_produce must be one of {supported}.")

    # Securely stream upload with early-abort bounds check, then validate image
    image_bytes = await read_image_stream(image)
    image_format, _, _ = validate_image(image_bytes)

    # Run assessment via configured inference strategy (mock or local model)
    scan_create = await run_inference(
        conn,
        image_bytes,
        expected_produce,
        settings,
        image_mime_type="image/jpeg" if image_format == "JPEG" else "image/png",
    )

    # Persist the assessment in SQLite and return the saved scan object
    return save_scan(conn, scan_create)


@router.get(
    "",
    response_model=ScanHistoryResponse,
    summary="List scan history",
    responses={
        200: {"description": "Paginated scan history, newest first."},
    },
)
def get_scans(
    limit: int = Query(
        default=20,
        ge=1,
        le=100,
        description="Maximum number of scans to return (1-100).",
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description="Offset index for pagination.",
    ),
    conn: sqlite3.Connection = Depends(get_db),
) -> ScanHistoryResponse:
    """List saved banana scan history ordered newest first, with ID breaking timestamp ties."""
    items, total = list_scans(conn, limit=limit, offset=offset)
    return ScanHistoryResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{id}",
    response_model=Scan,
    summary="Get single scan by ID",
    responses={
        200: {"description": "Saved scan object."},
        404: {"description": "Scan not found."},
    },
)
def get_scan_by_id(
    id: str = Path(
        ...,
        description="Unique scan ID.",
        min_length=1,
        max_length=64,
        pattern=r"^[a-zA-Z0-9_\-]+$",
    ),
    conn: sqlite3.Connection = Depends(get_db),
) -> Scan:
    """Retrieve an individual scan record by its unique ID."""
    scan = get_scan(conn, id)
    if scan is None:
        raise NotFoundError(f"Scan with ID '{id}' was not found.")
    return scan


@router.delete(
    "/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete scan by ID",
    responses={
        204: {"description": "Scan deleted successfully."},
        404: {"description": "Scan not found."},
    },
)
def delete_scan_by_id(
    id: str = Path(
        ...,
        description="Unique scan ID.",
        min_length=1,
        max_length=64,
        pattern=r"^[a-zA-Z0-9_\-]+$",
    ),
    conn: sqlite3.Connection = Depends(get_db),
) -> Response:
    """Delete a scan record from history. Returns 204 on success or 404 if not found."""
    deleted = delete_scan(conn, id)
    if not deleted:
        raise NotFoundError(f"Scan with ID '{id}' was not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)

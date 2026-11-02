"""Scan history and assessment endpoints (docs/API.md)."""

import sqlite3

from fastapi import APIRouter, Depends, Path, Query, Response, status

from app.db import delete_scan, get_scan, list_scans
from app.dependencies import get_db
from app.errors import NotFoundError
from app.schemas import Scan, ScanHistoryResponse

router = APIRouter(prefix="/api/v1/scans", tags=["Scans"])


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

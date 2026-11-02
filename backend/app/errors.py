"""Standardized error responses conforming to docs/API.md."""

import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("ripewise")


class ErrorDetail(BaseModel):
    code: str
    message: str
    retryable: bool


class ErrorResponse(BaseModel):
    error: ErrorDetail


class AppException(Exception):
    """Base application exception returning structured API error envelope."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        retryable: bool = False,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retryable = retryable
        super().__init__(message)


class ImageTooLargeError(AppException):
    def __init__(
        self, message: str = "Image exceeds maximum allowed size or pixel count."
    ) -> None:
        super().__init__(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            code="IMAGE_TOO_LARGE",
            message=message,
            retryable=False,
        )


class UnsupportedImageFormatError(AppException):
    def __init__(
        self, message: str = "Unsupported image format; only JPEG and PNG are accepted."
    ) -> None:
        super().__init__(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            code="UNSUPPORTED_IMAGE_FORMAT",
            message=message,
            retryable=False,
        )


class InvalidRequestError(AppException):
    def __init__(self, message: str = "Invalid request payload or parameters.") -> None:
        super().__init__(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="INVALID_REQUEST",
            message=message,
            retryable=False,
        )


class NotFoundError(AppException):
    def __init__(self, message: str = "Requested resource was not found.") -> None:
        super().__init__(
            status_code=status.HTTP_404_NOT_FOUND,
            code="NOT_FOUND",
            message=message,
            retryable=False,
        )


class InvalidModelResponseError(AppException):
    def __init__(
        self, message: str = "Model response could not be parsed or validated."
    ) -> None:
        super().__init__(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="INVALID_MODEL_RESPONSE",
            message=message,
            retryable=True,
        )


class ModelUnavailableError(AppException):
    def __init__(
        self, message: str = "The model service is unavailable. Please try again."
    ) -> None:
        super().__init__(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="MODEL_UNAVAILABLE",
            message=message,
            retryable=True,
        )


class ModelTimeoutError(AppException):
    def __init__(
        self, message: str = "The model request exceeded its timeout."
    ) -> None:
        super().__init__(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            code="MODEL_TIMEOUT",
            message=message,
            retryable=True,
        )


class InternalError(AppException):
    def __init__(self, message: str = "An unexpected internal error occurred.") -> None:
        super().__init__(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTERNAL_ERROR",
            message=message,
            retryable=False,
        )


def make_error_response(
    status_code: int, code: str, message: str, retryable: bool
) -> JSONResponse:
    """Format an error payload into the standard envelope."""
    payload = {
        "error": {
            "code": code,
            "message": message,
            "retryable": retryable,
        }
    }
    return JSONResponse(status_code=status_code, content=payload)


def register_exception_handlers(app: FastAPI) -> None:
    """Register application-wide exception handlers conforming to docs/API.md."""

    @app.exception_handler(AppException)
    async def app_exception_handler(
        _request: Request, exc: AppException
    ) -> JSONResponse:
        return make_error_response(
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            retryable=exc.retryable,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # Avoid leaking internal structure while providing helpful field names
        errors = exc.errors()
        messages = []
        for err in errors:
            loc = " -> ".join(
                str(item) for item in err.get("loc", []) if item != "body"
            )
            msg = err.get("msg", "invalid")
            messages.append(f"{loc}: {msg}" if loc else msg)
        detail_msg = (
            "; ".join(messages)
            if messages
            else "Invalid request parameters or payload."
        )
        return make_error_response(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="INVALID_REQUEST",
            message=detail_msg,
            retryable=False,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        code_map = {
            404: "NOT_FOUND",
            405: "METHOD_NOT_ALLOWED",
            413: "IMAGE_TOO_LARGE",
            415: "UNSUPPORTED_IMAGE_FORMAT",
            422: "INVALID_REQUEST",
            502: "INVALID_MODEL_RESPONSE",
            503: "MODEL_UNAVAILABLE",
            504: "MODEL_TIMEOUT",
        }
        code = code_map.get(exc.status_code, "HTTP_ERROR")
        retryable = exc.status_code in {502, 503, 504}
        return make_error_response(
            status_code=exc.status_code,
            code=code,
            message=str(exc.detail) if exc.detail else "An HTTP error occurred.",
            retryable=retryable,
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(
        _request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled error processing request: %s", exc)
        return make_error_response(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTERNAL_ERROR",
            message="An unexpected backend or persistence failure occurred.",
            retryable=False,
        )

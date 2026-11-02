"""Image validation service enforcing docs/API.md constraints and security hardening."""

import io

from fastapi import UploadFile
from PIL import Image

from app.errors import (
    ImageTooLargeError,
    InvalidRequestError,
    UnsupportedImageFormatError,
)

# Contract constraints from docs/API.md:
# Maximum 10 MiB (10,485,760 bytes) and 20 million decoded pixels
MAX_IMAGE_BYTES: int = 10 * 1024 * 1024  # 10,485,760 bytes
MAX_DECODED_PIXELS: int = 20_000_000
ALLOWED_IMAGE_FORMATS: frozenset[str] = frozenset({"JPEG", "PNG"})
CHUNK_SIZE: int = 64 * 1024  # 64 KiB buffer chunks for safe streaming

# Harden Pillow against decompression bombs (pixel flood attacks)
Image.MAX_IMAGE_PIXELS = MAX_DECODED_PIXELS


async def read_image_stream(upload_file: UploadFile) -> bytes:
    """Read an uploaded file in chunks, aborting early if size exceeds MAX_IMAGE_BYTES.

    Prevents memory exhaustion attacks from unbounded uploads.
    """
    buffer = bytearray()
    while chunk := await upload_file.read(CHUNK_SIZE):
        buffer.extend(chunk)
        if len(buffer) > MAX_IMAGE_BYTES:
            raise ImageTooLargeError(
                f"Image file size exceeds the 10 MiB ({MAX_IMAGE_BYTES} bytes) limit."
            )

    if not buffer:
        raise InvalidRequestError("Uploaded image file is empty.")

    return bytes(buffer)


def validate_image(image_bytes: bytes) -> tuple[str, int, int]:
    """Validate image bytes against size, format, and dimension constraints.

    Returns (format, width, height) if valid, or raises an AppException.
    """
    if not image_bytes:
        raise InvalidRequestError("Uploaded image file is empty.")

    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ImageTooLargeError(
            f"Image file size ({len(image_bytes)} bytes) exceeds the 10 MiB limit."
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            fmt = img.format
            width, height = img.size
            if fmt not in ALLOWED_IMAGE_FORMATS:
                raise UnsupportedImageFormatError(
                    f"Image format '{fmt}' is not supported; only JPEG and PNG are accepted."
                )
            total_pixels = width * height
            if total_pixels > MAX_DECODED_PIXELS:
                raise ImageTooLargeError(
                    f"Decoded image dimensions ({width}x{height} = {total_pixels} pixels) "
                    f"exceed the maximum limit of {MAX_DECODED_PIXELS} pixels."
                )
            img.verify()
        # verify() alone does not reject every truncated JPEG. Decode only after
        # the dimensions have passed the pixel bound.
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.load()
    except (ImageTooLargeError, UnsupportedImageFormatError):
        raise
    except Image.DecompressionBombError as exc:
        raise ImageTooLargeError(
            f"Image decoded pixel count exceeds {MAX_DECODED_PIXELS} pixels."
        ) from exc
    except Exception as exc:
        raise InvalidRequestError("Corrupt or invalid image file.") from exc

    return fmt, width, height

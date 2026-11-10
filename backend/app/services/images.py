"""Image validation service enforcing docs/API.md constraints and security hardening."""

import io
from dataclasses import dataclass
from typing import Literal

from fastapi import UploadFile
from PIL import Image, ImageFilter, ImageOps, ImageStat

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


# Photos are shrunk before the model sees them: 512 px photos took about 8 s per
# scan in team testing, while a full-size 1254 px photo stalled a CPU model.
MODEL_IMAGE_MAX_SIDE = 768
# Quality limits are deliberately loose so real photos are not rejected:
# brightness is the mean grey level (0-255); sharpness is the 99.9th percentile
# edge strength inside the photo, so a small fruit on a plain table still counts
# (sharp photos scored 80-211 even with the banana at 20% of the width;
# strongly blurred <= 9; moderately blurred 15-18 still passes).
MIN_BRIGHTNESS = 35
MIN_SHARPNESS = 12

PhotoProblem = Literal["too_dark", "no_detail"]


@dataclass(frozen=True)
class ModelPhoto:
    """A validated upload prepared for the model, with its quality measurements."""

    jpeg: bytes
    width: int
    height: int
    brightness: float
    sharpness: int
    problem: PhotoProblem | None


def prepare_for_model(image_bytes: bytes) -> ModelPhoto:
    """Shrink a validated photo to a JPEG for the model and check its quality.

    Applies the camera's EXIF rotation and puts transparent areas on white.
    """
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA", "P"):
            rgba = img.convert("RGBA")
            rgb = Image.new("RGB", rgba.size, (255, 255, 255))
            rgb.paste(rgba, mask=rgba.getchannel("A"))
        else:
            rgb = img.convert("RGB")
    rgb.thumbnail(
        (MODEL_IMAGE_MAX_SIDE, MODEL_IMAGE_MAX_SIDE), Image.Resampling.LANCZOS
    )

    grey = rgb.convert("L")
    brightness = ImageStat.Stat(grey).mean[0]
    sharpness = _edge_strength(grey)
    problem: PhotoProblem | None = None
    if brightness < MIN_BRIGHTNESS:
        problem = "too_dark"
    elif sharpness < MIN_SHARPNESS:
        problem = "no_detail"

    buffer = io.BytesIO()
    rgb.save(buffer, format="JPEG", quality=90)
    return ModelPhoto(
        jpeg=buffer.getvalue(),
        width=rgb.width,
        height=rgb.height,
        brightness=round(brightness, 1),
        sharpness=sharpness,
        problem=problem,
    )


def _edge_strength(grey: Image.Image) -> int:
    """99.9th percentile edge strength, ignoring the photo border."""
    edges = grey.filter(ImageFilter.FIND_EDGES)
    if edges.width > 8 and edges.height > 8:
        edges = edges.crop((3, 3, edges.width - 3, edges.height - 3))
    histogram = edges.histogram()
    target, seen = 0.999 * sum(histogram), 0
    for value, count in enumerate(histogram):
        seen += count
        if seen >= target:
            return value
    return 255

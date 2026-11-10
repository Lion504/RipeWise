"""Photos are shrunk to a JPEG for the model and checked before it is called."""

import io

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

from app.services.images import MODEL_IMAGE_MAX_SIDE, prepare_for_model


def detailed_photo(size=(1200, 900), background=(255, 255, 255)) -> Image.Image:
    """A yellow banana-like shape with brown spots on a plain background."""
    img = Image.new("RGB", size, background)
    draw = ImageDraw.Draw(img)
    w, h = size
    draw.ellipse([w * 0.1, h * 0.3, w * 0.9, h * 0.7], fill=(235, 205, 60))
    for i in range(40):
        x, y = w * (0.15 + 0.017 * i), h * (0.4 + 0.004 * (i % 25))
        draw.ellipse([x, y, x + 6, y + 6], fill=(110, 70, 20))
    return img


def encode(img: Image.Image, fmt="JPEG", **kwargs) -> bytes:
    buffer = io.BytesIO()
    img.save(buffer, format=fmt, **kwargs)
    return buffer.getvalue()


def test_large_photo_is_shrunk_to_a_jpeg_and_passes():
    photo = prepare_for_model(encode(detailed_photo((2000, 1500))))
    assert photo.problem is None
    assert (photo.width, photo.height) == (MODEL_IMAGE_MAX_SIDE, 576)
    with Image.open(io.BytesIO(photo.jpeg)) as sent:
        assert sent.format == "JPEG"
        assert sent.size == (MODEL_IMAGE_MAX_SIDE, 576)


def test_small_photo_is_not_enlarged():
    photo = prepare_for_model(encode(detailed_photo((400, 300))))
    assert (photo.width, photo.height) == (400, 300)


def test_transparent_png_is_put_on_white():
    rgba = detailed_photo((300, 300)).convert("RGBA")
    rgba.putpixel((0, 0), (0, 0, 0, 0))
    photo = prepare_for_model(encode(rgba, "PNG"))
    with Image.open(io.BytesIO(photo.jpeg)) as sent:
        assert min(sent.convert("RGB").getpixel((0, 0))) > 240


def test_camera_rotation_is_applied():
    exif = Image.Exif()
    exif[0x0112] = 6  # stored sideways; display rotated 90 degrees
    photo = prepare_for_model(encode(detailed_photo((600, 400)), exif=exif))
    assert (photo.width, photo.height) == (400, 600)


def test_very_dark_photo_is_reported():
    dark = ImageEnhance.Brightness(detailed_photo()).enhance(0.1)
    photo = prepare_for_model(encode(dark))
    assert photo.problem == "too_dark"


def test_dim_but_readable_photo_passes():
    dim = ImageEnhance.Brightness(detailed_photo()).enhance(0.3)
    assert prepare_for_model(encode(dim)).problem is None


def test_small_fruit_on_a_plain_background_passes():
    img = Image.new("RGB", (1600, 1200), (255, 255, 255))
    img.paste(detailed_photo((320, 240)), (640, 480))
    assert prepare_for_model(encode(img)).problem is None


def test_blurred_or_featureless_photo_is_reported():
    blurred = detailed_photo().filter(ImageFilter.GaussianBlur(8))
    assert prepare_for_model(encode(blurred)).problem == "no_detail"
    plain = Image.new("RGB", (300, 300), "yellow")
    assert prepare_for_model(encode(plain)).problem == "no_detail"

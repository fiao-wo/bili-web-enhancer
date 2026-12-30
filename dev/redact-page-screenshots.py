"""Irreversibly mosaic third-party content in the real Bilibili page evidence.

Usage:
    python dev/redact-page-screenshots.py

The script reads the raw headless captures in ``dev/``, replaces every region
that contains site chrome, uploader/video metadata, covers, avatars and
thumbnails with a coarse, opaque mosaic, and writes the sanitized result to
both ``docs/screenshots/`` and the original ``dev/`` path. It never writes an
unredacted copy. Only Pillow (already used by the dev probes) is required.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DEV = ROOT / "dev"
PUBLIC = ROOT / "docs" / "screenshots"


def mosaic(image: Image.Image, box: tuple[int, int, int, int], block: int) -> None:
    """Replace one rectangle with opaque block averages (then nearest-neighbor)."""
    x0, y0, x1, y1 = box
    crop = image.crop(box)
    width, height = crop.size
    small = crop.resize(
        (max(1, (width + block - 1) // block), max(1, (height + block - 1) // block)),
        Image.Resampling.BOX,
    )
    image.paste(small.resize((width, height), Image.Resampling.NEAREST), (x0, y0))


# Coordinates are pixels in the full-resolution 2400x1350 capture.
# Deliberately overlap regions: the goal is irreversibility, not pretty blur.
MASKS_2400 = {
    # Site header: Bilibili logo, navigation, search box, account shortcuts.
    "header": (0, 0, 2400, 64, 26),
    # Main video title, view count, danmaku count, publish time.
    "video-metadata": (0, 78, 1330, 170, 28),
    # Bilibili TV logo burn-in in the otherwise black, unplayed player.
    "player-logo": (735, 565, 1140, 770, 24),
    # Player action bar, like/coin/favorite/share counts, tags, ad slots below.
    "engagement": (0, 1168, 1712, 1350, 28),
    # Entire right rail: uploader avatar/name/bio/buttons, ad artwork, collection
    # list, every recommendation thumbnail/title/uploader/statistic.
    "right-rail": (1714, 62, 2400, 1350, 24),
}

# Coordinates for the earlier 1920x1080 real-page capture.
MASKS_1920 = {
    "header": (0, 0, 1920, 58, 26),
    "video-metadata": (0, 70, 1120, 154, 28),
    "player-logo": (575, 438, 925, 625, 24),
    "engagement": (0, 932, 1423, 1080, 28),
    "right-rail": (1423, 54, 1920, 1080, 24),
}


def redact(
    source_name: str,
    masks: dict[str, tuple[int, int, int, int, int]],
    public_name: str | None = None,
) -> None:
    source = DEV / source_name
    with Image.open(source) as opened:
        image = opened.convert("RGB")
    width, height = image.size
    assert (width, height) == ((2400, 1350) if public_name else (1920, 1080)), (source_name, image.size)
    for box in masks.values():
        mosaic(image, box[:4], box[4])
    if public_name:
        PUBLIC.mkdir(parents=True, exist_ok=True)
        out = PUBLIC / public_name
    else:
        out = DEV / source_name
    # No EXIF/metadata is carried over: save an opaque RGB image with no metadata.
    image.save(out, format="PNG", optimize=True)
    if public_name:
        # Also replace the private source capture so the repository workspace
        # does not retain an extra unmasked copy after redaction.
        image.save(source, format="PNG", optimize=True)
    print(f"redacted {out.relative_to(ROOT)} ({len(masks)} regions, {width}x{height})")


if __name__ == "__main__":
    # Both the public screenshot and the private dev capture are written from
    # the already-redacted pixels; no unredacted copy is kept by this script.
    redact("real-page-unlimited-2400.png", MASKS_2400, "bilibili-unlimited-2400.png")
    redact("real-page-native-title-always.png", MASKS_1920)

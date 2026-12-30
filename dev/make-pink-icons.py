"""Draw the extension's own Bilibili-pink icon set from one 1024px master.

The mark deliberately uses only two large panes: a wide play pane and a
compact recommendation pane. It has no thin text strokes, so it stays legible
at the 16px and 32px toolbar sizes as well as in store listings.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parent.parent
ICON_DIR = ROOT / "icons"
MASTER = 1024


def build_master() -> Image.Image:
    # Bilibili's familiar pink (#FB7299) anchors the gradient; the lighter
    # top and deeper bottom are from the same pink family.
    gradient = Image.linear_gradient("L").resize((MASTER, MASTER))
    tile = ImageOps.colorize(gradient, "#FF8FB2", "#F45B8E").convert("RGBA")

    mask = Image.new("L", (MASTER, MASTER), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, MASTER - 1, MASTER - 1), radius=232, fill=255
    )
    tile.putalpha(mask)

    draw = ImageDraw.Draw(tile)
    # A thick white video/title pane with a large play triangle.
    draw.rounded_rectangle((132, 238, 606, 804), radius=96, fill="#FFF8FB")
    draw.polygon([(304, 402), (304, 634), (478, 518)], fill="#F35E91")
    # A simpler, lighter second pane = the recommendation column.
    draw.rounded_rectangle((650, 238, 892, 804), radius=88, fill="#FFE1EC")
    # Two generously rounded marks hint at recommendation cards without
    # introducing hairline detail that disappears at 16px.
    draw.rounded_rectangle((700, 388, 842, 438), radius=25, fill="#F77EA5")
    draw.rounded_rectangle((700, 498, 842, 548), radius=25, fill="#F77EA5")

    return tile


def main() -> None:
    master = build_master()
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        target = ICON_DIR / f"icon{size}.png"
        image = master.resize((size, size), Image.Resampling.LANCZOS)
        image.save(target, optimize=True)
        print(f"{target.name}: {image.width}x{image.height}, {target.stat().st_size} bytes")

    store_dir = ROOT / "store"
    store_dir.mkdir(parents=True, exist_ok=True)
    logo = master.resize((300, 300), Image.Resampling.LANCZOS)
    logo.save(store_dir / "logo-300.png", optimize=True)
    print(f"logo-300.png: {logo.width}x{logo.height}, {(store_dir / 'logo-300.png').stat().st_size} bytes")

    docs_dir = ROOT / "docs" / "screenshots"
    docs_dir.mkdir(parents=True, exist_ok=True)
    preview = master.resize((512, 512), Image.Resampling.LANCZOS)
    preview.save(docs_dir / "icon-preview-512.png", optimize=True)
    print(f"icon-preview-512.png: {preview.width}x{preview.height}, {(docs_dir / 'icon-preview-512.png').stat().st_size} bytes")


if __name__ == "__main__":
    main()

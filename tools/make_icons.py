"""Generate the PWA icons (orange tile with a white dumbbell). Pure Python, no dependencies.
Run:  python tools/make_icons.py
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "icons"
BG_TOP = (255, 122, 26)
BG_BOT = (255, 176, 32)
FG = (26, 12, 0)


def inside_round_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def render(size, maskable=False):
    s = size
    # Dumbbell geometry in unit coords (0..1); maskable keeps it inside the 80% safe zone.
    k = 0.72 if maskable else 1.0
    o = (1 - k) / 2
    parts = [  # (x0, y0, x1, y1, radius) unit coords
        (0.17, 0.30, 0.29, 0.70, 0.04),  # left outer plate
        (0.29, 0.36, 0.37, 0.64, 0.03),  # left inner plate
        (0.37, 0.46, 0.63, 0.54, 0.02),  # bar
        (0.63, 0.36, 0.71, 0.64, 0.03),  # right inner plate
        (0.71, 0.30, 0.83, 0.70, 0.04),  # right outer plate
    ]
    parts = [((o + a * k) * s, (o + b * k) * s, (o + c * k) * s, (o + d * k) * s, r * k * s) for a, b, c, d, r in parts]
    tile_r = 0 if maskable else s * 0.22
    rows = []
    ss = 3  # supersampling for smooth edges
    for y in range(s):
        row = bytearray([0])
        t = y / (s - 1)
        bg = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        for x in range(s):
            cov_tile = cov_fg = 0
            for sy in range(ss):
                for sx in range(ss):
                    px = x + (sx + 0.5) / ss
                    py = y + (sy + 0.5) / ss
                    if tile_r == 0 or inside_round_rect(px, py, 0, 0, s, s, tile_r):
                        cov_tile += 1
                        if any(inside_round_rect(px, py, *p) for p in parts):
                            cov_fg += 1
            n = ss * ss
            if cov_tile == 0:
                row += bytes((0, 0, 0, 0))
                continue
            f = cov_fg / cov_tile
            col = tuple(int(bg[i] * (1 - f) + FG[i] * f) for i in range(3))
            row += bytes((*col, int(255 * cov_tile / n)))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", s, s, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    (OUT / "icon-192.png").write_bytes(render(192))
    (OUT / "icon-512.png").write_bytes(render(512))
    (OUT / "icon-maskable-512.png").write_bytes(render(512, maskable=True))
    print("icons written to", OUT)

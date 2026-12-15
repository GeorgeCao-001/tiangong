#!/usr/bin/env python3
"""Convert a raw RGBA buffer (WebGL bottom-up) to an upright PNG."""
import sys, numpy as np
from PIL import Image
raw, w, h, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
arr = np.fromfile(raw, dtype=np.uint8).reshape((h, w, 4))[::-1]
Image.fromarray(arr[:, :, :3], "RGB").save(out, optimize=True)
print(f"[rgba] {out} {w}x{h}")

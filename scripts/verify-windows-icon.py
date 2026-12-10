"""Verify that the Windows executables contain the official icon, not Electron's default."""
import argparse
import io
import struct
from pathlib import Path

import pefile
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def icon_images(data):
    count = struct.unpack_from("<H", data, 4)[0]
    for i in range(count):
        w, h, colors, reserved, planes, bits, size, offset = struct.unpack_from("<BBBBHHII", data, 6 + 16*i)
        yield (w or 256, h or 256), data[offset:offset+size]


def icon_resources(exe):
    pe = pefile.PE(str(exe))
    try:
        for entry in pe.DIRECTORY_ENTRY_RESOURCE.entries:
            if entry.id == 3:  # RT_ICON
                for resource in entry.directory.entries:
                    for lang in resource.directory.entries:
                        d = lang.data.struct
                        yield pe.get_data(d.OffsetToData, d.Size)
    finally:
        pe.close()


def pixels(blob, size):
    # Both PNG and DIB resources can be loaded as a single-entry ICO.
    w,h = size
    ico = struct.pack("<HHHBBBBHHII",0,1,1,w%256,h%256,0,0,1,32,len(blob),22)+blob
    try:
        with Image.open(io.BytesIO(ico)) as image:
            return image.convert("RGBA").tobytes()
    except (OSError, ValueError, SyntaxError):
        return None


def verify(exe):
    expected = list(icon_images((ROOT/"resources/brand/okestre.ico").read_bytes()))
    resources = list(icon_resources(exe))
    matches = []
    for size, blob in expected:
        if blob in resources:
            matches.append(size)
            continue
        original = pixels(blob,size)
        if original is not None and any(pixels(r,size)==original for r in resources):
            matches.append(size)
    print(f"{exe.name}: official icon sizes {matches}",flush=True)
    assert len(matches)>=3 and (256,256) in matches, "Official icon absent or incomplete"


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("executables",nargs="+")
    for raw in parser.parse_args().executables:
        exe=(ROOT/raw).resolve()
        assert exe.is_relative_to(ROOT) and exe.is_file()
        verify(exe)

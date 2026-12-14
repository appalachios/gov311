"""Rebuild dashboard/counties.json with Python 3.9+ and no extra packages.

Run python3 scripts/refresh-tn-geometry.py [path-to-downloaded-zip].
The normal dashboard build uses the checked-in geometry offline.
"""
import hashlib
import json
import math
import sys
import xml.etree.ElementTree as ET
from io import BytesIO
from itertools import groupby
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
YEAR = "2025"
WIDTH = 1000
# Census Bureau cartographic boundary files, national counties at 1:5,000,000.
SOURCE = f"https://www2.census.gov/geo/tiger/GENZ{YEAR}/kml/cb_{YEAR}_us_county_5m.zip"
SHA256 = "19f80cd87ad2e51146b8a7de496428c950e57f725b4eb74674efcb5059fa4678"


def read_counties():
    if len(sys.argv) > 1:
        data = Path(sys.argv[1]).read_bytes()
    else:
        with urlopen(SOURCE, timeout=60) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("Verify the Census archive before updating its checksum.")
    with ZipFile(BytesIO(data)) as archive:
        document = ET.fromstring(archive.read(f"cb_{YEAR}_us_county_5m.kml"))
    counties = {}
    for place in document.iterfind(".//{*}Placemark"):
        fields = {d.get("name"): d.text for d in place.iterfind(".//{*}SimpleData")}
        if fields["STUSPS"] == "TN":
            counties[fields["NAMELSAD"]] = [
                [tuple(map(float, point.split(",")[:2])) for point in ring.text.split()]
                for ring in place.iterfind(".//{*}LinearRing/{*}coordinates")
            ]
    if len(counties) != 95:
        raise ValueError("Expected all 95 Tennessee counties.")
    return counties


def label(rings):
    # Area-weighted centroid, including disjoint parts. Check it still falls
    # inside the displayed polygon after rounding the SVG coordinates.
    edges = [(a, b) for ring in rings for a, b in zip(ring, ring[1:])]
    area = cx = cy = 0
    for (x, y), (u, v) in edges:
        cross = x * v - y * u
        area += cross
        cx += (x + u) * cross
        cy += (y + v) * cross
    px, py = round(cx / (3 * area), 2), round(cy / (3 * area), 2)
    crossings = sum(
        x + (py - y) * (u - x) / (v - y) > px
        for (x, y), (u, v) in edges if (y > py) != (v > py)
    )
    if crossings % 2 != 1:
        raise ValueError(f"Label at {px}, {py} falls outside its county.")
    return px, py


def main():
    counties = read_counties()
    lon, lat = zip(*(p for rings in counties.values() for ring in rings for p in ring))
    west, north = min(lon), max(lat)
    # Equidistant cylindrical projection with a standard parallel at mid-state.
    # Apply one transform to all vertices to preserve matching county lines.
    sx = WIDTH / (max(lon) - west)
    sy = sx / math.cos(math.radians((north + min(lat)) / 2))
    height = math.ceil((north - min(lat)) * sy)
    features = []
    for name, polygons in sorted(counties.items()):
        slug = "nashville" if name == "Davidson County" else name.lower().replace(" ", "-")
        county_id = f"us/tn/{slug}"
        if not (ROOT / "data" / county_id / "jurisdiction.yaml").is_file():
            raise ValueError(f"No jurisdiction for {name}.")
        rings = []
        for polygon in polygons:
            vertices = ((round((x - west) * sx, 2), round((north - y) * sy, 2)) for x, y in polygon)
            # Consecutive points can coincide after rounding.
            rings.append([point for point, _ in groupby(vertices)])
        x, y = label(rings)
        path = "".join("M" + "L".join(f"{u},{v}" for u, v in ring[:-1]) + "Z" for ring in rings)
        features.append(dict(id=county_id, name=name, path=path, x=x, y=y))

    result = dict(source=SOURCE, vintage=YEAR, width=WIDTH, height=height, counties=features)
    (ROOT / "dashboard/counties.json").write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()

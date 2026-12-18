"""Carve the approved sheets on the same metric grid used by the client."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image
from check import check

root = Path(__file__).resolve().parents[2]
source = root / "assets" / "vehicles"
report = root / "test-results" / "carve"
sys.path.insert(0, str(root / "tools" / "sprite-stacking" / "scripts"))
import views_to_slices as slicer


def contacts(mask):
    """Rear and front tyre centres on a longitudinal ground-contact mask."""
    edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
    if len(edges) != 4:
        raise ValueError(f"expected two separate tyre contacts, got edges {edges}")
    return edges.reshape(2, 2).mean(axis=1) / len(mask)


def build(spec):
    model = spec["model"]
    w, length, h = spec["columns"], spec["rows"], spec["layers"]
    with Image.open(source / f"{model}-views.png") as image:
        sheet = np.array(image.convert("RGBA"))
    raw = slicer.find_views(slicer.remove_background(sheet, tol=28), order="reading")
    warnings = slicer.check_view_alignment(raw)
    top, side, front, back = raw
    # Top points down (+Y). Reverse the left-facing side and rear camera.
    side = side[:, ::-1]
    # The lowest layer is clear of the air dams on the low-slung cars.
    measured = contacts(side[-round(len(side) / h):, :, 3].any(axis=0))
    target = np.array([spec["rear"], spec["front"]])
    if np.max(abs(measured - target)) * length > 0.5:
        raise ValueError(f"{model}: side view axles changed: {measured} vs {target}")

    views = [
        slicer.fit(top, w, length),
        slicer.fit(side, length, h),
        slicer.fit(front, w, h),
        slicer.fit(back, w, h)[:, ::-1],
    ]
    if slicer.check_view_alignment(views, tol=0):
        raise ValueError(f"{model}: inconsistent projection grid")
    cleaned = [slicer.strip_outline(view, dark=70) for view in views]
    top, side, front, back = slicer.one_palette(cleaned, 24)
    vol = slicer.carve(top, side, front, back, shade=0.2, bevel=1)
    baked = contacts(vol[0, :, :, 3].any(axis=1))
    error = abs(baked - target) * length
    print(f"{model}: {len(warnings)} raw warnings; axle errors {error.round(3)} voxels")
    if max(error) > 0.5:
        raise ValueError(f"{model}: tyre contacts moved after carving")
    if thin := slicer.thin_runs(vol):
        raise ValueError(f"{model}: persistent 1px parts in layers {thin}")

    strip = report / "strips" / f"{model}.png"
    Image.fromarray(np.concatenate(list(vol), axis=1)).save(strip)
    check(strip, h)
    display = [top, side[:, ::-1], front, back[:, ::-1]]
    slicer.build_preview(vol, display, report / f"{model}.png")
    slicer.build_html_viewer(vol, display, report / f"{model}.html", title=model)
    return {
        "rawWarnings": warnings,
        "grid": [w, length, h],
        "sideContacts": measured.tolist(),
        "renderContacts": target.tolist(),
        "stripContacts": baked.tolist(),
        "errorVoxels": error.tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--preview", action="store_true", help="stage only in test-results")
    mode.add_argument("--check", action="store_true", help="compare both copies without updating")
    args = parser.parse_args()
    specs = json.loads(subprocess.check_output([
        "node", "--experimental-strip-types", "--input-type=module", "-e",
        "import {geometry} from './apps/client/art/geometry.ts';"
        "console.log(JSON.stringify(geometry))",
    ], cwd=root))
    (report / "strips").mkdir(parents=True, exist_ok=True)
    results = {spec["model"]: build(spec) for spec in specs}
    (report / "alignment.json").write_text(json.dumps(results, indent=2), encoding="utf8")
    if args.preview:
        return
    for model in results:
        staged = report / "strips" / f"{model}.png"
        for folder in [source, root / "apps" / "client" / "public"]:
            path = folder / staged.name
            if args.check:
                with Image.open(staged) as a, Image.open(path) as b:
                    if not np.array_equal(np.asarray(a), np.asarray(b)):
                        raise ValueError(f"stale vehicle strip: {path}")
            else:
                shutil.copyfile(staged, path)


if __name__ == "__main__":
    main()

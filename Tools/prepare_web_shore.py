"""Extract lightweight X/Z outlines for the procedural Three.js diorama.

uv run --with usd-core --with numpy --with scipy --with shapely Tools/prepare_web_shore.py
"""

import json
from pathlib import Path

import numpy as np
from pxr import Usd, UsdGeom
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import shapely

ROOT = Path(__file__).resolve().parents[1] / "WestLake"
SIMPLIFY = 0.00012


def mesh_triangles(stage, name):
    mesh = UsdGeom.Mesh(stage.GetPrimAtPath(f"/WestLake/{name}"))
    points = np.asarray(mesh.GetPointsAttr().Get())
    matrix = mesh.ComputeLocalToWorldTransform(Usd.TimeCode.Default())
    transform = np.asarray(matrix)
    points = points @ transform[:3, :3] + transform[3, :3]
    assert np.all(np.asarray(mesh.GetFaceVertexCountsAttr().Get()) == 3), name
    faces = np.asarray(mesh.GetFaceVertexIndicesAttr().Get()).reshape(-1, 3)
    return points[faces], points


def project(triangles):
    triangles = shapely.polygons(triangles[:, :, [0, 2]])
    return shapely.union_all(triangles[shapely.area(triangles) > 1e-12], grid_size=1e-7)


def mesh_projection(stage, name):
    triangles, points = mesh_triangles(stage, name)
    return project(triangles), points


def polygons(geometry):
    return sorted(shapely.get_parts(geometry), key=lambda item: -item.area)


def rings(polygon):
    return [
        [[round(x, 6), round(z, 6)] for x, z in list(ring.coords)[:-1]]
        for ring in [polygon.exterior, *polygon.interiors]
    ]


def clean(geometry, tolerance=SIMPLIFY):
    return shapely.union_all([
        shapely.Polygon(part.exterior, [
            hole for hole in part.interiors if shapely.Polygon(hole).area > 1e-8
        ])
        for part in polygons(geometry) if part.area > 1e-8
    ]).simplify(tolerance)


def lotus_details(stage):
    # The numbered scenery meshes also contain paths and plants elsewhere.
    garden = shapely.box(-0.352, -0.208, -0.249, -0.097)
    details = {}
    for name, mesh in (("platforms", "ScenicMat_051_38"), ("deck", "ScenicMat_040_70"),
                       ("rails", "ScenicMat_045_71")):
        geometry, _ = mesh_projection(stage, mesh)
        outline = clean(geometry.intersection(garden), 0.00004)
        details[name] = [rings(part) for part in polygons(outline)]

    leaves, _ = mesh_projection(stage, "ScenicMat_061_53")
    leaves = leaves.intersection(garden)
    x, z = np.meshgrid(np.arange(-0.350, -0.249, 0.002), np.arange(-0.197, -0.102, 0.002))
    x[1::2] += 0.001
    inside = shapely.contains_xy(leaves, x, z)
    positions = list(zip(x[inside], z[inside]))
    # Keep isolated pads that fall between grid points.
    positions.extend((point.x, point.y)
                     for part in polygons(leaves) if 1e-7 < part.area < 1e-6
                     for point in [part.representative_point()])
    details["leaves"] = [[round(x, 6), round(z, 6)] for x, z in positions]
    blooms, _ = mesh_projection(stage, "ScenicMat_064_51")
    details["blooms"] = [[round(point.x, 6), round(point.y, 6)]
                         for part in polygons(blooms.intersection(garden)) if part.area > 1e-8
                         for point in [part.representative_point()]]
    return details


def temple_terraces(stage):
    triangles, _ = mesh_triangles(stage, "ScenicMat_068_36")
    temple = shapely.box(-0.631, -0.268, -0.401, -0.009)
    heights = triangles[:, :, 1].mean(axis=1)
    levels = []
    for level in (.036, .0398, .044, .049, .054):
        area = project(triangles[np.abs(heights-level) < .00002]).intersection(temple)
        levels.append((level, clean(area, .00058)))
    footprint = clean(shapely.union_all([area for _, area in levels]).buffer(.00024).buffer(-.00024), .00005)
    return levels, footprint


def connected_parts(triangles):
    vertices, inverse = np.unique(np.rint(triangles.reshape(-1, 3) / .000045).astype(int),
                                  axis=0, return_inverse=True)
    faces = inverse.reshape(-1, 3)
    graph = coo_matrix((np.ones(faces.size), (faces.ravel(), np.roll(faces, 1, axis=1).ravel())),
                       shape=(len(vertices), len(vertices)))
    _, labels = connected_components(graph, directed=False)
    return np.split(vertices[np.argsort(labels, kind="stable")] * .000045,
                    np.flatnonzero(np.diff(np.sort(labels))) + 1)


def precinct_groves(stage):
    # Fit a location and size per trunk. The web scene grows its own canopies.
    areas = [(-.275, .350, .119, .107), (-.523, -.145, .125, .147), (.354, .285, .129, .126)]
    triangles, _ = mesh_triangles(stage, "ScenicMat_088_15")
    positions = []
    for group in connected_parts(triangles):
        low, high = group.min(axis=0), group.max(axis=0)
        dx, height, dz = high - low
        x, _, z = (low + high) * .5
        if not (.002 < height < .028 and max(dx, dz) < .026):
            continue
        if any(((x-a)/rx)**2 + ((z-b)/rz)**2 < 1 for a, b, rx, rz in areas):
            size = np.clip(height * 1.35, .0034, .0157)
            positions.append([round(float(v), 6) for v in (x, z, size)])
    return dict(areas=areas, positions=sorted(positions))


def lake_island_details(stage):
    # Architectural outlines and planting measurements drive fresh web geometry.
    paving = [mesh_projection(stage, name)[0] for name in
              ("MAT_XY_Stone_Path_46", "MAT_XY_LargeGreyTiles_47", "MAT_XY_Platform_Stone_87")]
    walks = clean(shapely.union_all(paving).buffer(.00023).buffer(-.00023), .00016)
    plants = {}
    for key, name, bounds, width in [
        ("gardenWillows", "Mat_00_13", (-.020, .031, .132, .163), .010),
        ("heartTrees", "ScenicMat_032_29", (.005, -.123, .063, -.067), .010),
        ("ruanTrees", "ScenicMat_032_29", (-.062, -.117, -.007, -.068), .010),
    ]:
        triangles, _ = mesh_triangles(stage, name)
        x0, z0, x1, z1 = bounds
        centres = triangles.mean(axis=1)
        chosen = ((x0 < centres[:, 0]) & (centres[:, 0] < x1) &
                  (z0 < centres[:, 2]) & (centres[:, 2] < z1))
        rows = []
        if key != "gardenWillows":
            # The small islands use tree canopies split across several materials.
            # Use the measured crown positions and woody proportions instead of leaf geometry.
            for crown in polygons(project(triangles[chosen])):
                if crown.area < .0000027:
                    continue
                points = np.asarray(crown.exterior.coords)
                x, z = crown.representative_point().coords[0]
                diameter = np.clip(np.ptp(points, axis=0).max() * .84, .0038, .0095)
                rows.append([x, z, float(diameter)])
            plants[key] = sorted([[round(v, 6) for v in row] for row in rows])
            continue
        for group in connected_parts(triangles[chosen]):
            low, high = group.min(axis=0), group.max(axis=0)
            dx, height, dz = high - low
            if height < .0031 or max(dx, dz) > width or len(group) < 8:
                continue
            base = group[group[:, 1] < low[1] + .27 * height].mean(axis=0)
            size = np.clip(height * 1.10, .0039, .013)
            rows.append([float(base[0]), float(base[2]), float(size)])
        # A trunk can consist of separate bark pieces. Retain the tallest one at each base.
        kept = []
        for row in sorted(rows, key=lambda value: -value[2]):
            if not any(np.hypot(row[0]-x, row[1]-z) < .0037 for x, z, _ in kept):
                kept.append(row)
        plants[key] = sorted([[round(v, 6) for v in row] for row in kept])
    return [rings(part) for part in polygons(walks)], plants


def main():
    stage = Usd.Stage.Open(str(ROOT / "Native/Scenery.usdz"))
    fish, fish_points = mesh_projection(stage, "ScenicMat_049_48")
    fish = clean(fish.intersection(shapely.box(-.37, .27, -.185, .39)))
    fish_vertices = fish_points[(fish_points[:, 2] > .27) & (fish_points[:, 2] < .39)]
    fish_level = round(float(np.median(fish_vertices[:, 1])), 6)
    garden_outline = None
    waters = []
    for name, mesh in (("OpenLake", "OpenLake"), ("InnerLake", "InnerLake"),
                       ("GardenPonds", "GardenPonds"), ("QuyuanLotusPond", "ScenicMat_048_49")):
        projected, points = mesh_projection(stage, mesh)
        area = projected.area
        if name == "OpenLake":
            # Weld the nearly shared edge between the two authored lake faces.
            projected = projected.buffer(0.00005).buffer(-0.00005)
        outline = clean(projected)
        assert abs(outline.area / area - 1) < 0.005, name
        if name == "GardenPonds":
            garden_outline = clean(outline.union(fish).buffer(.00011).buffer(-.00011), .00003)
            outline = outline.difference(fish)
        print(f"{name}: USDZ {area:.9f}, outline {outline.area:.9f}")
        waters.append({"name": name, "level": round(float(points[:, 1].max()), 6),
                       "polygons": [rings(part) for part in polygons(outline)]})
    waters.append({"name": "FishViewingPond", "level": fish_level,
                   "polygons": [rings(part) for part in polygons(fish)]})

    garden, _ = mesh_projection(stage, "Xiaoyingzhou_Baked_Turf_45")
    island_decks, _ = mesh_projection(stage, "ScenicMat_056_1")
    north, _ = mesh_projection(stage, "ScenicMat_059_35")
    # These meshes also contain mainland paths. Select the island components
    # using the landmark locations in the source model.
    xiaoyingzhou = polygons(garden)[0]
    garden_basin = max(xiaoyingzhou.interiors, key=lambda ring: shapely.Polygon(ring).area)
    huxinting = next(part for part in polygons(island_decks)
                    if part.covers(shapely.Point(0.032, -0.096)))
    ruangongdun = next(part for part in polygons(island_decks)
                      if part.covers(shapely.Point(-0.035, -0.094)))
    gushan = polygons(north.intersection(shapely.box(-0.16, -0.31, -0.026, -0.20)))[0]
    islands = {name: rings(shapely.Polygon(part.exterior).simplify(SIMPLIFY))[0]
               for name, part in [("xiaoyingzhou", xiaoyingzhou), ("huxinting", huxinting),
                                  ("ruangongdun", ruangongdun), ("gushan", gushan)]}

    def ring_source(ring):
        chunks = [json.dumps(ring[i:i+6], separators=(",", ":"))[1:-1]
                  for i in range(0, len(ring), 6)]
        return "      [\n        " + ",\n        ".join(chunks) + "\n      ]"

    def polygon_source(polygon):
        return "    [\n" + ",\n".join(ring_source(ring) for ring in polygon) + "\n    ]"

    lines = ["// Generated from Native/Scenery.usdz by Tools/prepare_web_shore.py.",
             "// X/Z coordinates in model metres. Each polygon starts with its outer ring.",
             "export const waterRegions = ["]
    for region in waters:
        name, level = region["name"], region["level"]
        lines.extend([f"  {{ name: '{name}', level: {level}, polygons: [",
                      ",\n".join(polygon_source(p) for p in region["polygons"]),
                      "  ] },"])
    lines.extend(["];", "", "export const islandOutlines = {"])
    lines.extend(f"  {name}: {ring_source(ring).lstrip()}," for name, ring in islands.items())
    lines.extend(["};", "", "export const gardenBasin = " + ring_source(rings(shapely.Polygon(garden_basin).simplify(.00018))[0]).lstrip() + ";",
                  "", "export const lotusGarden = {"])
    for name, data in lotus_details(stage).items():
        source = ring_source(data).lstrip() if name in ("leaves", "blooms") else (
            "[\n" + ",\n".join(polygon_source(polygon) for polygon in data) + "\n  ]"
        )
        lines.append(f"  {name}: {source},")
    lines.extend(["};", ""])
    lines.extend(["export const fishGardenShore = [",
                  ",\n".join(polygon_source(rings(part)) for part in polygons(garden_outline)),
                  "];", ""])
    terraces, temple_ground = temple_terraces(stage)
    lines.append("export const lingyinTerraces = [")
    for level, area in terraces:
        lines.extend([f"  {{ level: {level}, polygons: [",
                      ",\n".join(polygon_source(rings(part)) for part in polygons(area)),
                      "  ] },"])
    lines.extend(["];", "", "export const lingyinGround = [",
                  ",\n".join(polygon_source(rings(part)) for part in polygons(temple_ground)),
                  "];", "", "export const precinctGroves = {"])
    lines.extend(f"  {name}: {ring_source(data).lstrip()}," for name, data in precinct_groves(stage).items())
    lines.extend(["};", ""])
    walks, island_plants = lake_island_details(stage)
    lines.extend(["export const islandGardenWalks = [", ",\n".join(polygon_source(p) for p in walks), "];", ""])
    lines.append("export const islandPlants = {")
    lines.extend(f"  {name}: {ring_source(data).lstrip()}," for name, data in island_plants.items())
    lines.extend(["};", ""])
    (ROOT / "Web/shore-layout.js").write_text("\n".join(lines))


if __name__ == "__main__":
    main()

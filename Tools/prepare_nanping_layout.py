"""Measure the courts, hillside and planting of Nanping for procedural rendering.

uv run --with usd-core --with numpy --with scipy --with shapely Tools/prepare_nanping_layout.py
"""

import json

import numpy as np
import shapely
from pxr import Usd

from prepare_dike_layout import survey_grid, tree_locations
from prepare_web_shore import ROOT, clean, mesh_triangles, polygons, project, rings


def main():
    scene = Usd.Stage.Open(str(ROOT / 'Native/Scenery.usdz'))
    paving, _ = mesh_triangles(scene, 'ScenicMat_068_36')
    zone = shapely.box(-.250, .439, -.112, .614)
    elevations = [.026, .0297, .0324, .0351]
    height = paving[:, :, 1].mean(axis=1)
    courts = [
        clean(project(paving[np.abs(height-level)<.00002]).intersection(zone), .00016)
        for level in elevations
    ]
    foundation = clean(shapely.union_all(courts).buffer(.00016).buffer(-.00016), .00012)

    terrain, _ = mesh_triangles(scene, 'ScenicMat_073_5')
    hillside = shapely.box(-.308, .395, -.055, .653)
    hill = survey_grid(terrain, hillside, -.308, .395, .006, 43, 44, .018)
    grove = shapely.affinity.scale(shapely.Point(-.183,.521).buffer(1), .072, .094)
    trees = []
    stone_interior = foundation.buffer(-.0015)
    for name, spreading, k in [('ScenicMat_088_15', 0, .65), ('ScenicMat_044_27', 1, 1.0)]:
        trunks, _ = mesh_triangles(scene, name)
        for x,z,y,size in tree_locations(trunks,grove):
            if not shapely.contains_xy(stone_interior,x,z):
                trees.append([x,z,y,round(size*k,5),spreading])

    def row(value):
        return json.dumps(value, separators=(',',':'))

    def outline(area):
        return [rings(part) for part in polygons(area)]

    result = [
        '// Layout measurements in model metres from Tools/prepare_nanping_layout.py.',
        'export const nanpingTerraces = [',
        *(f'  {{ level: {y}, polygons: {row(outline(g))} }},' for y,g in zip(elevations,courts)),
        '];',
        'export const nanpingGround = '+row(outline(foundation))+';',
        f"export const nanpingHill = {{ x: {hill['x']}, z: {hill['z']}, step: {hill['step']}, heights: [",
        ',\n'.join('  '+row(line) for line in hill['heights']),
        '] };',
        'export const nanpingTrees = [',
        ',\n'.join('  '+', '.join(row(t) for t in trees[i:i+4]) for i in range(0,len(trees),4)),
        '];',
    ]
    (ROOT / 'Web/nanping-layout.js').write_text('\n'.join(result)+'\n')


if __name__ == '__main__':
    main()

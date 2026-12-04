"""Measure the outer ridge and its shoulder for the procedural display rim.

uv run --with usd-core --with numpy --with scipy --with shapely Tools/prepare_rim_profile.py
"""

import json

import numpy as np
from pxr import Usd

from prepare_web_shore import ROOT, mesh_triangles


def main():
    stage = Usd.Stage.Open(str(ROOT / 'Native/Scenery.usdz'))
    radius, count = .674, 600
    insets = [0, .009, .020, .035, .051, .067]
    direction = np.arange(count) * (2*np.pi/count)
    _, section = mesh_triangles(stage, 'ScenicMat_084_0')
    top = section[section[:,1]>.0053]
    angles = np.arctan2(top[:,2],top[:,0])
    ridge = np.interp(direction,angles,top[:,1],period=2*np.pi)

    # Sample the shoulder without carrying over the source triangles or textures.
    triangles,_ = mesh_triangles(stage, 'ScenicMat_073_5')
    x = (radius-np.asarray(insets[1:])[:,None])*np.cos(direction)
    z = (radius-np.asarray(insets[1:])[:,None])*np.sin(direction)
    heights = np.full(x.shape, -np.inf)
    close = np.hypot(triangles[:,:,0],triangles[:,:,2]).max(axis=1)>radius-insets[-1]-.005
    for a,b,c in triangles[close]:
        dx,dz = b[[0,2]]-a[[0,2]]
        ex,ez = c[[0,2]]-a[[0,2]]
        det = dx*ez-dz*ex
        if abs(det)<1e-12:
            continue
        u = ((x-a[0])*ez-(z-a[2])*ex)/det
        v = (dx*(z-a[2])-dz*(x-a[0]))/det
        hit = (u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)
        heights[hit] = np.maximum(heights[hit],a[1]+u[hit]*(b[1]-a[1])+v[hit]*(c[1]-a[1]))

    def row(values):
        items = [round(float(y),6) if np.isfinite(y) else None for y in values]
        groups = [json.dumps(items[i:i+12], separators=(',',':'))[1:-1]
                  for i in range(0,len(items),12)]
        return '  [\n    '+',\n    '.join(groups)+'\n  ]'

    profile = ',\n'.join(row(values) for values in [ridge,*heights])
    source = (
        '// Polar height measurements from Tools/prepare_rim_profile.py.\n'
        f'export const rimRadius = {radius};\n'
        f'export const rimInsets = {json.dumps(insets)};\n'
        f'export const rimHeights = [\n{profile}\n];\n'
    )
    (ROOT/'Web/rim-profile.js').write_text(source)
    print('Survey:', count, 'angles;', int(np.isfinite(heights).sum()), 'shoulder samples')


if __name__ == '__main__':
    main()

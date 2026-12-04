"""Measure dike trees and sample the Gushan hillside for procedural web scenery.

uv run --with usd-core --with numpy --with scipy --with shapely Tools/prepare_dike_layout.py
"""

import json

import numpy as np
import shapely
from pxr import Usd
from scipy.spatial import cKDTree

from prepare_web_shore import ROOT, connected_parts, mesh_triangles, polygons, project


def tree_locations(trunks, area):
    centres = trunks.mean(axis=1)
    use = trunks[shapely.contains_xy(area, centres[:, 0], centres[:, 2])]
    sizes = []
    for part in connected_parts(use):
        low = part.min(axis=0)
        height = np.ptp(part[:, 1])
        if not .002 <= height <= .009:
            continue
        x, base, z = part[part[:, 1] < low[1] + .28*height].mean(axis=0)
        if not shapely.contains_xy(area, x, z):
            continue
        sizes.append([x, z, base, np.clip(height*2.22,.0049,.0116)])
    trees = []
    for point in sorted(sizes, key=lambda row: -row[3]):
        if all(np.hypot(point[0]-x,point[1]-z) > .0028 for x,z,_,_ in trees):
            trees.append(point)
    return np.round(sorted(trees), 5).tolist()


def survey_grid(triangles, area, x0, z0, step, columns, rows, fill):
    # Sample the top surface on a regular survey grid. Vertical cliffs and the
    # triangulation in the source asset are never transferred to the web scene.
    x, z = np.meshgrid(x0+np.arange(columns)*step, z0+np.arange(rows)*step)
    y = np.full(x.shape, -np.inf)
    centres = triangles.mean(axis=1)
    local = area.buffer(.008)
    for a,b,c in triangles[shapely.intersects_xy(local,centres[:,0],centres[:,2])]:
        dx, dz = b[[0,2]] - a[[0,2]]
        ex, ez = c[[0,2]] - a[[0,2]]
        det = dx*ez-dz*ex
        if abs(det) < 1e-12:
            continue
        u = ((x-a[0])*ez-(z-a[2])*ex)/det
        v = (dx*(z-a[2])-dz*(x-a[0]))/det
        hit = (u >= -1e-7) & (v >= -1e-7) & (u+v <= 1+1e-7)
        y[hit] = np.maximum(y[hit], a[1]+u[hit]*(b[1]-a[1])+v[hit]*(c[1]-a[1]))
    y[~np.isfinite(y)] = fill
    return dict(x=x0,z=z0,step=step,heights=np.round(y,5).tolist())


def gushan_canopies(stage, trunks, island):
    trees = np.asarray(tree_locations(trunks,island.buffer(-.0007)))
    foliage = []
    for name in ('ScenicMat_032_29','ScenicMat_033_30','ScenicMat_034_28'):
        triangles,_ = mesh_triangles(stage,name)
        centres = triangles.mean(axis=1)
        foliage.extend(triangles[shapely.intersects_xy(island.buffer(.0021),centres[:,0],centres[:,2])])
    foliage = np.asarray(foliage)
    centres = foliage.mean(axis=1)
    distances, indices = cKDTree(trees[:,:2]).query(centres[:,[0,2]], k=6)
    above = centres[:,1,None] - trees[indices,2]
    # Compare neighbours at similar elevations so a crown at the foot of the
    # hill does not claim foliage from a trunk farther up the slope.
    cost = (distances/.0038)**2 + ((above-trees[indices,3]*.73)/.0034)**2
    cost += (above < .0015)*24
    owner = indices[np.arange(len(centres)), cost.argmin(axis=1)]
    crowns = []
    for i, (x,z,base,size) in enumerate(trees):
        leaves = foliage[(owner==i) & (centres[:,1] > base+.0016)].reshape(-1,3)
        if len(leaves) < 9:
            crowns.append([x,z,0,0,size*.44,size*.73,size*.85,size*.82,size*.38,0])
            continue
        plan = leaves[:,[0,2]]
        _, vectors = np.linalg.eigh(np.cov(plan.T))
        direction = vectors[:,-1]
        axis = np.arctan2(direction[1],direction[0]) % np.pi
        along = np.array([np.cos(axis),np.sin(axis)])
        across = np.array([-along[1],along[0]])
        oriented = plan @ np.stack([along,across],axis=1)
        low,high = np.quantile(oriented,[.055,.945],axis=0)
        shift = (low+high)*.5 @ np.stack([along,across]) - [x,z]
        dx,dz = np.clip(shift,-.00225,.00225)
        width,depth = np.clip((high-low)*1.20,.0036,.012)
        floor,top = np.quantile(leaves[:,1]-base,[.10,.93])
        height = np.clip((top-floor)*1.22,.0017,.0052)
        crowns.append([x,z,dx,dz,size*.44,max(.0030,(floor+top)*.5),width,depth,height,-axis])

    # Overall crown coverage is fitted against the projected foliage; the
    # website interprets every row as a new irregular procedural crown.
    crowns = np.asarray(crowns)
    target = project(foliage).intersection(island).area
    angles = np.arange(24)*2*np.pi/24
    cos,sin = np.cos(-crowns[:,9,None]),np.sin(-crowns[:,9,None])
    u = crowns[:,6,None]*.5*np.cos(angles)
    v = crowns[:,7,None]*.5*np.sin(angles)
    offsets = np.stack([u*cos-v*sin,u*sin+v*cos],axis=2)
    centres = (crowns[:,:2]+crowns[:,2:4])[:,None,:]
    lo,hi = .85,1.65
    for _ in range(9):
        scale = (lo+hi)*.5
        projected = shapely.union_all(shapely.polygons(centres+offsets*scale)).intersection(island).area
        if projected < target:
            lo = scale
        else:
            hi = scale
    crowns[:,6:8] *= (lo+hi)*.5
    return np.round(crowns,5).tolist()


def main():
    stage=Usd.Stage.Open(str(ROOT/'Native/Scenery.usdz'))
    terrain,_=mesh_triangles(stage,'ScenicMat_059_35')
    area=shapely.box(-.16,-.31,-.026,-.20)
    island=polygons(project(terrain).intersection(area))[0]
    trunks,_=mesh_triangles(stage,'ScenicMat_044_27')
    su=shapely.LineString([[-.202,-.225],[-.1835,-.132],[-.1586,-.017],
        [-.133,.116],[-.106,.237],[-.0665,.343],[-.050,.397]]).buffer(.009)
    bai=shapely.LineString([[-.038,-.253],[-.017,-.271],[.032,-.304],
        [.076,-.322],[.114,-.335]]).buffer(.008)
    data={'suTrees':tree_locations(trunks,su),'baiTrees':tree_locations(trunks,bai),
          'gushanTrees':gushan_canopies(stage,trunks,island),
          'gushanHill':survey_grid(terrain,island,-.157,-.291,.003,46,31,.01605)}
    source=['// Field measurements in model metres from Tools/prepare_dike_layout.py.']
    for key,value in data.items():
        if isinstance(value,list):
            rows=[', '.join(json.dumps(row,separators=(',',':')) for row in value[i:i+4]) for i in range(0,len(value),4)]
            source += [f'export const {key} = [',',\n'.join('  '+r for r in rows),'];']
        else:
            x,z,step,heights = value.values()
            source += [f'export const {key} = {{ x: {x}, z: {z}, step: {step}, heights: [',
                       ',\n'.join('  '+json.dumps(row,separators=(',',':')) for row in heights),'] };']
    (ROOT/'Web/dike-layout.js').write_text('\n'.join(source)+'\n')


if __name__=='__main__':
    main()

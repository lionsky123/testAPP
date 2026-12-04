import { BufferGeometry, Float32BufferAttribute, Mesh } from './vendor/three-r187.js';
import { atlasSpan, mainLake, innerLake, gardenPonds, lotusPond, fishPond, shorelineTexture, triangulateFootprint } from './landscape.js';
import { makeLakeWaterMaterial } from './lake-water-material.js';

export function makeWater() {
  const material = makeLakeWaterMaterial(shorelineTexture(), atlasSpan);
  const positions = [], indices = [], exposures = [], tints = [];
  const surface = new BufferGeometry();
  const waters = [[mainLake,1,.019],[innerLake,.23,.006],[gardenPonds,.17,.006],[lotusPond,.12,.006],[fishPond,.09,.005]];
  for (const [region,exposure,maxEdge] of waters) {
    const start = indices.length;
    for (const polygon of region.polygons) {
      const grid = triangulateFootprint(polygon,maxEdge);
      const offset = positions.length/3;
      for (const [x,z] of grid.points) {
        positions.push(x,region.level,z);
        exposures.push(exposure);
        tints.push(region === lotusPond ? 1 : region === fishPond ? .40 : 0);
      }
      for (const index of grid.indices) indices.push(offset+index);
    }
    surface.addGroup(start,indices.length-start,0);
  }
  surface.setAttribute('position',new Float32BufferAttribute(positions,3));
  surface.setAttribute('exposure',new Float32BufferAttribute(exposures,1));
  surface.setAttribute('lotusTint',new Float32BufferAttribute(tints,1));
  surface.setIndex(indices);
  const mesh = new Mesh(surface,material);
  mesh.name = '西湖水面';
  return { mesh, advance(time) { material.uniforms.seconds.value = time; } };
}

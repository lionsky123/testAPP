import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DataTexture,
  Float32BufferAttribute, LinearFilter, Mesh, MeshStandardMaterial, RedFormat, SRGBColorSpace, Vector3,
} from './vendor/three-r187.js';
import earcut, { refine } from './vendor/earcut-3.2.4.js';
import { fishGardenShore, gardenBasin, islandOutlines, lingyinGround, waterRegions } from './shore-layout.js';
import { groveCounts, reliefAxis, reliefSupport, reliefWeights } from './scenery-fit.js';
import { nanpingGround, nanpingHill, nanpingTerraces } from './nanping-layout.js';
import { rimHeights, rimInsets, rimRadius } from './rim-profile.js';

export const radius = rimRadius;
export const plinthRadius = 0.681;
const [mainLake, gardenWater, gardenPonds, lotusPond, fishPond] = waterRegions;
export { mainLake, gardenPonds, lotusPond, fishPond };
export const innerLake = { ...gardenWater, polygons: [[gardenBasin]] };
export const lakeLevel = mainLake.level;
export const atlasSpan = 1.4;

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
const mix = (a, b, f) => a + (b - a) * f;
export function smooth(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function hash(x, z) {
  const n = Math.imul(x + 381, 374761393) + Math.imul(z - 287, 668265263);
  const k = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  const a = smooth(0, 1, x - i), b = smooth(0, 1, z - j);
  return mix(mix(hash(i,j), hash(i+1,j), a), mix(hash(i,j+1), hash(i+1,j+1), a), b);
}

export function curve(points, closed = false) {
  return new CatmullRomCurve3(points.map(([x,z]) => new Vector3(x,0,z)), closed, 'centripetal');
}

export function beam(props,tint,a,b,width,height) {
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
  props.add('box',tint,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,
    Math.hypot(dx,dy,dz),height,width,-Math.atan2(dz,dx),Math.atan2(dy,Math.hypot(dx,dz)));
}

function edges(rings, level = lakeLevel) {
  return rings.flatMap(ring => ring.map(([x,z],i) => {
    const [nextX,nextZ] = ring[(i+1) % ring.length];
    const dx = nextX-x, dz = nextZ-z;
    return [x,z,dx,dz,1/(dx*dx+dz*dz),level];
  }));
}

const shoreRegions = [mainLake,{polygons:fishGardenShore,level:fishPond.level},lotusPond];
const groundEdges = shoreRegions.flatMap(({level,polygons}) => edges(polygons.flat(),level));
const waveEdges = [...groundEdges, ...edges(innerLake.polygons.flat()), ...edges(Object.values(islandOutlines))];
const templeEdges = edges(lingyinGround.flat());
const nanpingEdges = nanpingTerraces.map(({level,polygons})=>[level,edges(polygons.flat())]);
const nanpingMaxX = nanpingHill.x+nanpingHill.step*(nanpingHill.heights[0].length-1);
const nanpingMaxZ = nanpingHill.z+nanpingHill.step*(nanpingHill.heights.length-1);
const rimSegments = rimHeights[0].length;
const lastRimInset = rimInsets[rimInsets.length-1];
const shoulderStartSquared = (radius-lastRimInset)**2;

function measureShore(x, z, segments, result) {
  let inside = false, closest = Infinity, shoreLevel = lakeLevel;
  for (const [a,b,dx,dz,inv,level] of segments) {
    if ((b > z) !== (b+dz > z) && x < a + (z-b)*dx/dz) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x-a)*dx+(z-b)*dz)*inv));
    const ox = x-a-dx*t, oz = z-b-dz*t;
    const distance = ox*ox + oz*oz;
    if (distance < closest) {
      closest = distance;
      shoreLevel = level;
    }
  }
  result.distance = Math.sqrt(closest) * (inside ? -1 : 1);
  result.level = shoreLevel;
  return result;
}

const shoreSample = { distance: 0, level: lakeLevel };
const templeSample = { distance: 0, level: lakeLevel };
export function shoreDistance(x, z) {
  return measureShore(x,z,groundEdges,shoreSample).distance;
}

export function sampleSurvey({x:originX,z:originZ,step,heights},x,z) {
  const maxX=heights[0].length-1,maxZ=heights.length-1;
  const a=Math.max(0,Math.min(maxX,(x-originX)/step)),b=Math.max(0,Math.min(maxZ,(z-originZ)/step));
  const i=Math.min(Math.floor(a),maxX-1),j=Math.min(Math.floor(b),maxZ-1);
  return mix(mix(heights[j][i],heights[j][i+1],a-i),mix(heights[j+1][i],heights[j+1][i+1],a-i),b-j);
}

const reliefStep = reliefAxis[1]-reliefAxis[0];

function relief(x,z) {
  const first = coordinate => Math.max(0,Math.floor((coordinate-reliefSupport-reliefAxis[0])/reliefStep));
  const last = coordinate => Math.min(reliefAxis.length-1,Math.ceil((coordinate+reliefSupport-reliefAxis[0])/reliefStep));
  let height = 0;
  const endX = last(x), endZ = last(z);
  for (let j=first(z);j<=endZ;j++) {
    const dz = (z-reliefAxis[j])/reliefSupport;
    for (let i=first(x);i<=endX;i++) {
      const dx = (x-reliefAxis[i])/reliefSupport;
      const r = Math.sqrt(dx*dx+dz*dz);
      if (r<1) height += reliefWeights[j][i]*(1-r)**4*(4*r+1);
    }
  }
  return Math.max(0,height);
}

function blendShoulder(grade,x,z) {
  const squared=x*x+z*z;
  if(squared<=shoulderStartSquared) return grade;
  const inset=Math.min(lastRimInset,Math.max(0,radius-Math.sqrt(squared)));
  const azimuth=Math.atan2(z,x)*rimSegments/(Math.PI*2);
  const az=(azimuth+rimSegments)%rimSegments;
  const i=Math.floor(az), j=(i+1)%rimSegments, u=az-i;
  let k=0;
  while(inset>rimInsets[k+1]) k++;
  const a=mix(rimHeights[k][i],rimHeights[k][j],u);
  const b=mix(rimHeights[k+1][i],rimHeights[k+1][j],u);
  const y=mix(a,b,(inset-rimInsets[k])/(rimInsets[k+1]-rimInsets[k]));
  return mix(y,grade,smooth(.032,lastRimInset,inset));
}

export function groundHeight(x, z) {
  const {distance,level} = measureShore(x,z,groundEdges,shoreSample);
  if (distance < 0) return level - Math.min(.024, -distance*.66);
  const base = mix(level,lakeLevel,smooth(0,.020,distance));
  const detail = (noise(x*61,z*61)-.5)*.0020;
  const y=base+smooth(0,.012,distance)*(relief(x,z)+detail);
  if (x<-.390 && x>-.648 && z<.003 && z>-.285) {
    const distance=measureShore(x,z,templeEdges,templeSample).distance;
    const blend=smooth(0,.009,distance);
    return blendShoulder(mix(Math.min(.0345,y),y,blend),x,z);
  }
  if (x>nanpingHill.x&&x<nanpingMaxX&&z>nanpingHill.z&&z<nanpingMaxZ) {
    const fade=Math.min(x-nanpingHill.x,nanpingMaxX-x,z-nanpingHill.z,nanpingMaxZ-z);
    let slope=mix(y,sampleSurvey(nanpingHill,x,z),smooth(0,.026,fade));
    for(const [level,boundary] of nanpingEdges) {
      const gap=measureShore(x,z,boundary,templeSample).distance;
      slope=mix(Math.min(slope,level-.0013),slope,smooth(.0001,.008,gap));
    }
    return blendShoulder(slope,x,z);
  }
  return blendShoulder(y,x,z);
}

function surfaceGeometry(positions, indices, colors, normals) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  if (colors) geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  if (normals) geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  else geometry.computeVertexNormals();
  return geometry;
}

export function triangulateFootprint([outer,...holes], maxEdge, localEdge) {
  const points = outer.slice();
  const starts = [];
  for (const hole of holes) {
    starts.push(points.length);
    points.push(...hole);
  }
  const faces = earcut(points.flat(),starts);
  const pending = [];
  for (let i=0;i<faces.length;i+=3) pending.push([faces[i],faces[i+1],faces[i+2]]);
  const indices = [], midpoints = new Map();
  const limit = maxEdge*maxEdge;
  const edgeKey = (a,b) => a<b ? a+','+b : b+','+a;
  const lengthSquared = (a,b) => (points[a][0]-points[b][0])**2 + (points[a][1]-points[b][1])**2;
  while (pending.length) {
    let [a,b,c] = pending.pop();
    const ab = lengthSquared(a,b), bc = lengthSquared(b,c), ca = lengthSquared(c,a);
    const longest = Math.max(ab,bc,ca);
    if (longest <= limit && (!localEdge || longest <= localEdge(points[a],points[b],points[c])**2)) {
      indices.push(a,b,c);
      continue;
    }
    if (longest === bc) [a,b,c] = [b,c,a];
    else if (longest === ca) [a,b,c] = [c,a,b];
    // Each shared edge bisects at the same point on both sides.
    const key = edgeKey(a,b);
    let middle = midpoints.get(key);
    if (middle === undefined) {
      middle = points.length;
      points.push([(points[a][0]+points[b][0])*.5,(points[a][1]+points[b][1])*.5]);
      midpoints.set(key,middle);
    }
    pending.push([a,middle,c],[middle,b,c]);
  }
  // The adjacent triangle can have a different local edge limit. Walk both
  // sides of every bisected edge before flipping edges, so no T-junctions remain.
  for(let i=0;i<indices.length;i+=3) pending.push([indices[i],indices[i+1],indices[i+2]]);
  indices.length=0;
  while(pending.length) {
    let [a,b,c]=pending.pop();
    let middle=midpoints.get(edgeKey(a,b));
    if(middle===undefined) {
      middle=midpoints.get(edgeKey(b,c));
      if(middle!==undefined) [a,b,c]=[b,c,a];
      else {
        middle=midpoints.get(edgeKey(c,a));
        if(middle!==undefined) [a,b,c]=[c,a,b];
      }
    }
    if(middle===undefined) indices.push(a,b,c);
    else pending.push([a,middle,c],[middle,b,c]);
  }
  refine(indices,points.flat());
  // Counterclockwise X/Z triangles face down in 3D.
  for (let i=0;i<indices.length;i+=3) [indices[i+1],indices[i+2]] = [indices[i+2],indices[i+1]];
  return {points,indices};
}
const grass = new Color('#7b845e');
const canopy = new Color('#617760');
const coast = new Color('#aaa173');
const color = new Color();
const groundStyle = new MeshStandardMaterial({ vertexColors:true, roughness:.93 });

const rimOutline = Array.from({length:rimSegments},(_,i) => {
  const angle = i*2*Math.PI/rimSegments;
  return [radius*Math.cos(angle),radius*Math.sin(angle)];
});

export function terrainEdge() {
  return rimOutline.map(([x,z])=>[x,groundHeight(x,z),z]);
}

function groveDensity(x,z) {
  const last=groveCounts.length-1;
  const grid=value=>Math.max(0,Math.min(last,(value+.68)*(last+1)/1.36-.5));
  const gx=grid(x), gz=grid(z), i=Math.floor(gx), j=Math.floor(gz);
  const nextI=Math.min(last,i+1), nextJ=Math.min(last,j+1);
  return mix(mix(groveCounts[j][i],groveCounts[j][nextI],gx-i),
    mix(groveCounts[nextJ][i],groveCounts[nextJ][nextI],gx-i),gz-j);
}

function terrainGrain() {
  const size = 384;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size,size);
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const x=(i/size-.5)*atlasSpan, z=(.5-j/size)*atlasSpan;
    const mottling=.76+.22*noise(x*47,z*47)+.11*noise(x*124,z*124)+.065*noise(x*278,z*278);
    const pixel=(j*size+i)*4;
    image.data[pixel]=249*mottling;
    image.data[pixel+1]=253*mottling;
    image.data[pixel+2]=247*mottling;
    image.data[pixel+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function terrain() {
  const courts = [...lingyinGround,...nanpingGround];
  const openings = [...shoreRegions.flatMap(({polygons}) => polygons),...courts];
  const dryAreas = [[rimOutline,...openings.map(([outer])=>outer)],
    ...openings.flatMap(([, ...holes]) => holes.map(hole => [hole])), ...courts];
  const positions = [], colors = [], indices = [], normals = [], uv = [];
  const slope = new Vector3();
  const step = .004;
  const edgeLimit = (a,b,c)=>{
    const x=(a[0]+b[0]+c[0])/3,z=(a[1]+b[1]+c[1])/3;
    return x>-.302&&x<-.058&&z>.412&&z<.648 ? .0085 : .023;
  };
  for (const area of dryAreas) {
    const grid = triangulateFootprint(area,.023,edgeLimit);
    const offset = positions.length/3;
    for (const [x,z] of grid.points) {
      const y = groundHeight(x,z), d = Math.abs(shoreSample.distance);
      const forest=smooth(8,62,groveDensity(x,z));
      const patch = noise(x*30,z*30), valley = noise(x*9+2,z*9+2);
      const southernGrove=smooth(.29,.48,z)*(1-smooth(.59,.66,z));
      color.copy(grass).lerp(canopy,Math.min(1,.08+.57*forest+.20*patch+.12*valley+.16*southernGrove));
      color.multiplyScalar(1-.13*southernGrove);
      color.lerp(coast,(1-smooth(.0005,.0045,d))*.36);
      positions.push(x,y,z);
      colors.push(color.r,color.g,color.b);
      uv.push(x/atlasSpan+.5,z/atlasSpan+.5);
      // Use the continuous height field for lighting across narrow bank triangles.
      const dx = groundHeight(x-step,z)-groundHeight(x+step,z);
      const dz = groundHeight(x,z-step)-groundHeight(x,z+step);
      const bank = smooth(0,step*2,d);
      slope.set(dx*bank,2*step,dz*bank).normalize();
      normals.push(slope.x,slope.y,slope.z);
    }
    for (const index of grid.indices) indices.push(offset+index);
  }
  const geometry = surfaceGeometry(positions,indices,colors,normals);
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  const material = groundStyle.clone();
  material.map = terrainGrain();
  const mesh = new Mesh(geometry,material);
  mesh.name = '西湖地形';
  return mesh;
}

export function addGround(root) {
  root.add(terrain());
}

export function shorelineTexture() {
  const size = 320;
  const data = new Uint8Array(size*size);
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    const x = ((i+.5)/size-.5)*atlasSpan, z = ((j+.5)/size-.5)*atlasSpan;
    const d = measureShore(x,z,waveEdges,shoreSample).distance;
    data[j*size+i] = Math.round(255 * Math.min(1,Math.abs(d)/.16));
  }
  const mask = new DataTexture(data,size,size,RedFormat);
  mask.minFilter = mask.magFilter = LinearFilter;
  mask.needsUpdate = true;
  return mask;
}

export function makeIsland(outer, height, ponds = [], {rocky = false, shoreWidth = .013, bankHeight, maxEdge = .006} = {}) {
  const islandEdges = edges([outer]);
  const pondEdges = edges(ponds,innerLake.level);
  const {points,indices} = triangulateFootprint([outer,...ponds],maxEdge);
  const positions = [], colors = [];
  const turf = new Color(rocky ? '#818577' : '#6d7a54');
  const stone = new Color(rocky ? '#96958b' : '#868574');
  const heightAt = (x,z) => {
    const bank = Math.abs(measureShore(x,z,islandEdges,shoreSample).distance);
    const top = smooth(0,shoreWidth,bank);
    const summit = lakeLevel+height*top;
    const land = bankHeight ? bankHeight(x,z,summit) : summit;
    if (!pondEdges.length) return land;
    const pond = Math.abs(measureShore(x,z,pondEdges,shoreSample).distance);
    return mix(innerLake.level,land,smooth(0,.007,pond));
  };
  for (const [x,z] of points) {
    const y = heightAt(x,z);
    color.copy(stone).lerp(turf,smooth(lakeLevel,lakeLevel+height,y));
    color.multiplyScalar(.85+noise(x*248,z*248)*.22+.06*noise(x*381,z*381));
    positions.push(x,y,z);
    colors.push(color.r,color.g,color.b);
  }
  return {mesh:new Mesh(surfaceGeometry(positions,indices,colors),groundStyle),heightAt};
}

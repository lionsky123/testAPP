import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  SRGBColorSpace,
} from './vendor/three-r187.js';
import earcut from './vendor/earcut-3.2.4.js';
import { groundHeight, seeded } from './landscape.js';

const scale = .01065;
const widthScale = .0111;
const sideAngle = Math.PI/4;
const halfSide = Math.sin(sideAngle/2);
const apothem = Math.cos(sideAngle/2);
const stone = new Color('#99968f');
const brick = new Color('#b2a89b');
const archBrick = new Color('#b8a994');
const recess = new Color('#49433a');
const shadow = new Color('#282720');
const trim = new Color('#605b51');
const edge = new Color('#a69a8b');
const iron = new Color('#353631');

// Heights and corner radii traced from the bands in the supplied reference.
const ledges = [
  [.92,1.032],[1.89,1.012],[2.65,.993],[3.38,.974],[4.05,.950],[4.70,.923],
  [5.35,.892],[5.98,.865],[6.62,.833],[7.23,.801],[7.80,.766],[8.36,.733],
  [8.89,.695],[9.38,.658],[9.85,.621],[10.27,.573],
];

function masonryTexture() {
  const canvas = document.createElement('canvas');
  const width = 128, height = 1024, brickWidth = 13, course = 8;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const random = seeded(2816);
  ctx.fillStyle = '#898175';
  ctx.fillRect(0,0,width,height);
  for (let row=0;row<height/course;row++) for (let col=-1;col<width/brickWidth;col++) {
    const x = col*brickWidth+(row%2)*brickWidth/2+(random()-.5)*2;
    const y = row*course+.5;
    const value = Math.round(153+random()*30);
    ctx.fillStyle = `rgb(${value},${value-5},${value-12})`;
    ctx.fillRect(x,y,brickWidth-1,course-1);
    ctx.fillStyle = 'rgba(234,223,205,0.24)';
    ctx.fillRect(x,y,brickWidth-1,1);
    ctx.fillStyle = 'rgba(60,52,45,0.19)';
    ctx.fillRect(x,y+6,brickWidth-1,1);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function arch(width, bottom, height) {
  const radius = width/2;
  return [[-radius,bottom],[radius,bottom],...Array.from({length:7},(_,i) => {
    const angle = i*Math.PI/6;
    return [radius*Math.cos(angle),bottom+height-radius+radius*Math.sin(angle)];
  })];
}

function makeBrickwork(base) {
  const positions = [], indices = [], colors = [], uvs = [];
  const add = (angle,along,y,normal,tint) => {
    const index = positions.length/3;
    positions.push(along*Math.cos(angle)+normal*Math.sin(angle),y,normal*Math.cos(angle)-along*Math.sin(angle));
    uvs.push(.5+along/1.12+.040*Math.sin(angle*3),(y-base)/(12-base));
    colors.push(tint.r,tint.g,tint.b);
    return index;
  };
  const wallPanel = (rings, angle, depthAt, tint) => {
    const points = [], holes = [];
    for (const ring of rings) {
      if (points.length) holes.push(points.length);
      points.push(...ring);
    }
    const offset = positions.length/3;
    for (const [u,y] of points) add(angle,u,y,depthAt(y),tint);
    for (const face of earcut(points.flat(),holes)) indices.push(offset+face);
  };
  const moulding = profile => {
    for (let side=0;side<8;side++) {
      const angle = side*sideAngle;
      for (const [i,[y,r,tint]] of profile.entries()) {
        const a = add(angle,-r*halfSide,y,r*apothem,tint);
        const b = add(angle,r*halfSide,y,r*apothem,tint);
        if (i) indices.push(a-2,b-2,a,a,b-2,b);
      }
    }
  };

  moulding([
    [base,1.018,stone],[.60,1.018,stone],[.625,1.024,edge],[.67,1.006,trim],
    [.705,1.006,stone],[.738,.988,stone],[.759,.988,edge],[ledges[0][0]-.139,ledges[0][1]*.922,brick],
  ]);

  for (const [i,[height,r]] of ledges.entries()) {
    moulding([
      [height-.139,r*.922,brick],[height-.110,r*.922,edge],[height-.089,r*.951,trim],
      [height-.065,r*.951,shadow],[height-.034,r,trim],[height-.009,r*1.015,edge],
      [height+.018,r*.980,trim],[height+.035,r*.924,brick],
    ]);
    if (i===ledges.length-1) break;

    const [nextHeight,nextRadius] = ledges[i+1];
    const floor = height+.035, ceiling = nextHeight-.139;
    const tall = ceiling-floor;
    const low = r*.924, high = nextRadius*.922;
    const outline = [[-low*halfSide,floor],[low*halfSide,floor],[high*halfSide,ceiling],[-high*halfSide,ceiling]];
    const depthAt = y => apothem*(low+(high-low)*(y-floor)/tall);
    const width = r*.141;
    const sill = floor+tall*.20;
    const windowHeight = tall*.41;
    const opening = arch(width,sill,windowHeight);
    const surround = arch(width+.050,sill-.016,windowHeight+.041);
    for (let side=0;side<8;side++) {
      const angle = side*sideAngle;
      wallPanel([outline,surround],angle,depthAt,brick);
      wallPanel([surround,opening],angle,depthAt,archBrick);
      wallPanel([opening],angle,y=>depthAt(y)-.060,shadow);
      for (let j=0;j<opening.length;j++) {
        const [u,y] = opening[j];
        const [v,h] = opening[(j+1)%opening.length];
        const a = add(angle,u,y,depthAt(y),recess);
        const b = add(angle,v,h,depthAt(h),recess);
        const c = add(angle,u,y,depthAt(y)-.060,shadow);
        const d = add(angle,v,h,depthAt(h)-.060,shadow);
        indices.push(a,c,b,b,c,d);
      }
    }
  }

  // Narrow courses of corbelled brick form the tapering crown.
  const cap = [];
  for (let i=0;i<13;i++) {
    const t = i/13, start = 10.306+i*.073;
    const radius = .529*(1-t)**1.13+.029*t;
    cap.push([start,radius,trim],[start+.020,radius+.009,edge],[start+.057,radius-.006,brick]);
  }
  cap.push([11.255,.062,trim],[11.287,.050,shadow]);
  moulding(cap);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({map:masonryTexture(),vertexColors:true,roughness:.96,side:DoubleSide});
  const mesh = new Mesh(geometry,material);
  mesh.name = '保俶塔砖身';
  return mesh;
}

export function addBaochuPagoda(root,props,x,z) {
  const grade = [groundHeight(x,z)];
  for (let i=0;i<8;i++) {
    grade.push(groundHeight(x+widthScale*Math.sin(i*sideAngle),z+widthScale*Math.cos(i*sideAngle)));
  }
  const y = Math.max(.039,Math.min(Math.max(...grade)-.001,grade[0]+.0032));
  const brickwork = makeBrickwork((Math.min(...grade)-y)/scale-.15);
  brickwork.position.set(x,y,z);
  brickwork.scale.set(widthScale,scale,widthScale);
  root.add(brickwork);

  for (const [kind,y0,width,height] of [
    ['column',11.52,.045,.52],['octagon',11.316,.198,.040],['spire',11.397,.195,.122],
    ['octagon',11.475,.157,.030],['spire',11.539,.150,.102],['octagon',11.635,.124,.027],
    ['spire',11.680,.112,.075],['shrub',11.780,.085,.083],
  ]) {
    props.add(kind,iron,x,y+y0*scale,z,width*widthScale,height*scale,width*widthScale,sideAngle/2);
  }
}

import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace,
} from './vendor/three-r187.js';
import { groundHeight, seeded, triangulateFootprint } from './landscape.js';
import { lingyinTerraces } from './shore-layout.js';
import { lingyinHalls } from './scenic-sites.js';

const paving = new Color('#acaa9e');
const foundation = new Color('#898679');
const stepStone = new Color('#a7a398');
const ochre = new Color('#ad8b59');
const wood = new Color('#794333');
const darkWood = new Color('#5d3a2e');
const grilles = new Color('#b09161');
const panel = new Color('#614837');
const plaster = new Color('#b1a187');
const tile = new Color('#4b5051');
const ridge = new Color('#8a8272');
const bronze = new Color('#5f5141');
let courtTexture, fineCourtTexture;

function pavingTexture(cutWidth=19,cutDepth=14,toneRange=38) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=768;
  const ctx=canvas.getContext('2d'), random=seeded(703);
  ctx.fillStyle='#bcb7a9';
  ctx.fillRect(0,0,768,768);
  for(let row=0;row<Math.ceil(768/cutDepth);row++) for(let col=-1;col<=Math.ceil(768/cutWidth)+1;col++) {
    const x=col*cutWidth+(row%2)*cutWidth*.5,y=row*cutDepth;
    const tone=198+Math.floor(random()*toneRange);
    ctx.fillStyle=`rgb(${tone},${tone-3},${tone-10})`;
    ctx.fillRect(x+.55,y+.35,cutWidth-.8,cutDepth-.45);
    ctx.fillStyle='rgba(254,254,242,.15)';
    ctx.fillRect(x+.8,y+.55,cutWidth-1.5,1);
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

export function mountTerraces(root, terraces, [originX,originZ,width,depth], name,
  {surface=paving,skirt=foundation,fineTiles=false}={}) {
  const positions=[], indices=[], colors=[], uv=[];
  const tint=new Color();
  const vertex=(x,y,z,shade)=>{
    positions.push(x,y,z);
    tint.copy(shade);
    colors.push(tint.r,tint.g,tint.b);
    uv.push((x-originX)/width,(z-originZ)/depth);
  };
  for(const {level,polygons} of terraces) for(const polygon of polygons) {
    const grid=triangulateFootprint(polygon,.026), base=positions.length/3;
    for(const [x,z] of grid.points) vertex(x,level,z,surface);
    for(const i of grid.indices) indices.push(base+i);
    for(const ring of polygon) for(let i=0;i<ring.length;i++) {
      const [x,z]=ring[i], [nx,nz]=ring[(i+1)%ring.length];
      const start=positions.length/3;
      vertex(x,level,z,skirt);vertex(nx,level,nz,skirt);
      vertex(x,Math.min(level-.009,groundHeight(x,z)-.010),z,skirt);
      vertex(nx,Math.min(level-.009,groundHeight(nx,nz)-.010),nz,skirt);
      indices.push(start,start+1,start+2,start+2,start+1,start+3);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const map=fineTiles ? (fineCourtTexture??=pavingTexture(14,10,21)) : (courtTexture??=pavingTexture());
  const mesh=new Mesh(geometry,new MeshStandardMaterial({map,vertexColors:true,
    roughness:.96,side:DoubleSide}));
  mesh.name=name;
  root.add(mesh);
}

function localParts(props,x,z,angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return (kind,color,u,y,v,w,h,d)=>props.add(kind,color,x+u*c+v*s,y,z-u*s+v*c,w,h,d,angle);
}

function stairFlight(part,x,z,width,depth,low,high,steps) {
  for(let i=0;i<steps;i++) {
    const h=(high-low)*(steps-i)/steps, t=depth/steps;
    part('box',i%2?stepStone:paving,x,low+h*.5,z+t*(i+.5),width,h,t+.00014);
  }
}

function carvedHall(props,[x,z,w,d,angle,court,wall,roof,tiers],style) {
  const part=localParts(props,x,z,angle), floor=court+.0018;
  const forward=d*.383;
  part('box',foundation,0,court-.0007,0,w*.97,.004,d*.96);
  part('box',stepStone,0,floor-.00045,0,w*.92,.0012,d*.88);
  stairFlight(part,0,d*.434,w*(tiers===3?.70:.60),Math.min(.0047,d*.22),court-.00015,floor,3);

  const bays=w>.029?5:w>.016?3:2;
  const post=w*.025+.00028, spacing=w*.81/bays;
  const plasterTint=style==='temple'?ochre:plaster, trim=style==='temple'?grilles:stepStone;
  part('box',plasterTint,0,floor+wall*.46,-d*.024,w*.826,wall*.91,d*.672);
  for(const side of [-1,1]) {
    for(let i=0;i<=bays;i++) {
      const u=(i-bays*.5)*spacing;
      part('column',wood,u,floor+wall*.500,side*forward,post,wall,post);
      part('octagon',stepStone,u,floor+.00043,side*forward,post*1.65,.00086,post*1.65);
      part('box',darkWood,u,floor+wall*.928,side*forward,post*2.2,wall*.126,post*1.4);
    }
    for(let i=0;i<bays;i++) {
      const u=(i+.5-bays*.5)*spacing;
      const h=wall*(style==='temple'?.74:.70);
      part('box',panel,u,floor+h*.5,side*d*.322,spacing*.83,h,.00065);
      part('box',trim,u,floor+h*.818,side*d*.343,spacing*.76,.00037,.00046);
      for(let mullion=-2;mullion<=2;mullion++) {
        part('box',trim,u+mullion*spacing*.125,floor+h*.674,side*d*.345,.00036,h*.38,.00042);
      }
      part('box',darkWood,u,floor+wall*.958,side*d*.392,spacing*.89,wall*.109,.00072);
    }
  }
  for(let i=0;i<tiers;i++) {
    const factor=1-.20*i, eave=floor+wall+roof*.67*i;
    if(i) part('box',wood,0,eave-roof*.24,0,w*factor*.67,roof*.55,d*factor*.67);
    part('box',darkWood,0,eave-.00042,0,w*factor*.90,.0009,d*factor*.82);
    part('roof',tile,0,eave,0,w*factor*.50,roof*(1-i*.043),d*factor*.50);
    part('box',ridge,0,eave+roof*(1-i*.043)+.00016,0,w*factor*.294,.00058,.00078);
  }
}

function openPavilion(props,x,z,y,size,twoTiers) {
  const place=localParts(props,x,z,0);
  const height=size*.56;
  place('box',foundation,0,y-.0011,0,size*1.39,.0030,size*1.30);
  place('box',stepStone,0,y+.00027,0,size*1.44,.0011,size*1.34);
  stairFlight(place,0,size*.64,size*.69,size*.17,y-.0026,y+.00081,4);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*Math.PI/4;
    const u=Math.sin(a)*size*.349,v=Math.cos(a)*size*.349;
    place('column',wood,u,y+height*.5,v,size*.043,height,size*.046);
    place('octagon',stepStone,u,y+.0007,v,size*.067,.0010,size*.067);
  }
  place('octagon',darkWood,0,y+height-.0006,0,size*.81,.0013,size*.81);
  place('sweptRoof',tile,0,y+height,0,size*1.13,size*.35,size*1.10);
  if(twoTiers) {
    place('octagon',wood,0,y+height+size*.183,0,size*.53,size*.19,size*.53);
    place('sweptRoof',tile,0,y+height+size*.27,0,size*.83,size*.28,size*.82);
    place('spire',ridge,0,y+height+size*.56,0,size*.067,size*.09,size*.067);
  }
}

export function addPrecinctArchitecture(root,props) {
  mountTerraces(root,lingyinTerraces,[-.632,-.270,.235,.265],'灵隐寺五级石板台地');
  lingyinHalls.forEach(hall=>carvedHall(props,hall,'temple'));
  for(const [x,z,w,d,low,high] of [
    [-.5314,-.1997,.016,.008,.049,.054],[-.5182,-.1700,.019,.006,.044,.049],
    [-.5084,-.1410,.016,.0055,.0398,.044],[-.4931,-.0915,.020,.0048,.036,.0398],
    [-.5785,-.164,.011,.0055,.0398,.044],
  ]) stairFlight(localParts(props,x,z,.32),0,0,w,d,low,high,6);
  for(const [x,z,y] of [[-.497,-.101,.0398],[-.510,-.142,.044],[-.520,-.168,.049],[-.534,-.210,.054]]) {
    props.add('octagon',foundation,x,y+.00035,z,.0036,.0007,.0036);
    props.add('column',bronze,x,y+.0013,z,.0027,.0017,.0020);
    props.add('octagon',bronze,x,y+.0027,z,.0042,.0011,.0030);
    props.add('spire',ridge,x,y+.0041,z,.0037,.0024,.0025);
  }

  openPavilion(props,-.2913,.3146,.0238,.0180,true);
  carvedHall(props,[-.3099,.3356,.0192,.0098,.69,.0203,.0066,.0042,1],'garden');
  carvedHall(props,[-.2456,.3215,.0176,.0090,.175,.0204,.0044,.0039,1],'garden');

  carvedHall(props,[.3740,.2759,.0374,.0200,.15,.0218,.0114,.0086,1],'willows');
  carvedHall(props,[.3957,.2838,.0260,.0083,1.48,.0210,.0074,.0043,1],'willows');
  openPavilion(props,.2417,.2883,.0192,.0142,false);
  carvedHall(props,[.243,.2428,.0124,.0102,.05,.0182,.0046,.0035,1],'garden');
  props.add('box',stepStone,.385,.0199,.2527,.0088,.0036,.0071,.04);
  props.add('box',foundation,.385,.0195,.2555,.0053,.0028,.0073,.04);
}

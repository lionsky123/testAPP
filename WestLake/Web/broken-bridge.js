import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace,
} from './vendor/three-r187.js';
import earcut from './vendor/earcut-3.2.4.js';
import { beam, lakeLevel, seeded } from './landscape.js';

let stoneTexture;

function masonry() {
  if(stoneTexture) return stoneTexture;
  const canvas=document.createElement('canvas');
  canvas.width=768;
  canvas.height=384;
  const ctx=canvas.getContext('2d'), random=seeded(403);
  ctx.fillStyle='#95928a';
  ctx.fillRect(0,0,768,384);
  for(let row=0;row<20;row++) for(let col=-1;col<24;col++) {
    const x=col*32+(row%2)*16+random()*3;
    const y=row*19.2+(random()-.5)*1.8;
    const tone=Math.round(155+random()*38);
    ctx.fillStyle='rgb('+tone+','+(tone-1)+','+(tone-7)+')';
    ctx.fillRect(x,y,31.4,18.5);
    ctx.fillStyle='rgba(228,225,213,.35)';
    ctx.fillRect(x+.4,y,30.3,1.5);
    for(let i=0;i<28;i++) {
      ctx.fillStyle=random()>.45?'rgba(224,219,203,.18)':'rgba(52,51,45,.14)';
      ctx.fillRect(x+random()*29,y+1+random()*15,.6+random()*4,random()*2);
    }
  }
  stoneTexture=new CanvasTexture(canvas);
  stoneTexture.colorSpace=SRGBColorSpace;
  stoneTexture.anisotropy=4;
  return stoneTexture;
}

const wall=new Color('#d4d0c4'), coping=new Color('#d4cfc4');
const pier=new Color('#b6b1a7'), soffit=new Color('#8c897e');
const stoneRail=new Color('#aaa99e'), capStone=new Color('#c0bcaf'), treadStone=new Color('#aeab9e');
const abutmentStone=new Color('#a7a397');

function addRails(props,at,deck,halfWidth,sections,height,length) {
  const pillar=length>.040?.00063:.00040;
  for(const side of [-1,1]) {
    const off=side*(halfWidth-.00026);
    let previous;
    for(let i=0;i<=sections;i++) {
      const u=length*(.015+.97*i/sections),y=deck(u/length);
      const [x,,z]=at(u,y,off),span=length/sections;
      props.add('box',stoneRail,x,y+height*.44,z,pillar,height*.88,pillar);
      props.add('octagon',capStone,x,y+height*.89,z,pillar*1.22,height*.18,pillar*1.22,Math.PI/8);
      props.add('spire',capStone,x,y+height*1.05,z,pillar*.85,height*.20,pillar*.85);
      if(previous!==undefined) {
        for(const [h,w,thick] of [[.15,.88,.23],[.42,.61,.13],[.71,.76,.20]]) {
          const v=h*height;
          beam(props,stoneRail,at(previous,deck(previous/length)+v,off),at(u,y+v,off),pillar*w,height*thick);
        }
        if(length>.040) for(let j=1;j<=2;j++) {
          const s=u-span*j/3, p=at(s,deck(s/length),off);
          props.add('column',stoneRail,p[0],p[1]+height*.32,p[2],pillar*.37,height*.34,pillar*.37);
        }
      }
      previous=u;
    }
  }
  const bands=length>.04?30:8;
  for(let i=1;i<bands;i++) {
    const u=length*i/bands,y=deck(u/length)+.00009;
    beam(props,treadStone,at(u,y,-halfWidth+.00070),at(u,y,halfWidth-.00070),
      length>.04?.00022:.00020,.00018);
  }
}

export function makeStoneArch([[x,z],[endX,endZ]],props,{
  name,width,deck,span,rise,spring,sections,railHeight,foundation=lakeLevel-.0013,
}) {
  const length=Math.hypot(endX-x,endZ-z), alongX=(endX-x)/length,alongZ=(endZ-z)/length;
  const halfWidth=width*.5, centre=length*.497;
  const at=(u,y,offset)=>[x+u*alongX-offset*alongZ,y,z+u*alongZ+offset*alongX];
  const top=Array.from({length:33},(_,i)=>[length*i/32,deck(i/32)]);
  const opening=Array.from({length:29},(_,i)=>{
    const angle=i*Math.PI/28;
    return [centre+span*Math.cos(angle),spring+rise*Math.sin(angle)];
  });
  const face=[...top,[length,foundation],[centre+span,foundation],...opening,[centre-span,foundation],[0,foundation]];
  const faces=earcut(face.flat()),positions=[], indices=[],colors=[],uv=[];
  const tint=(length>.04?1:2.6), stoneWidth=length>.04?.00091:.00048;
  const point=(u,y,offset,color,deckUV=false)=>{
    const index=positions.length/3;
    positions.push(...at(u,y,offset));
    uv.push(u/length,deckUV?offset/(2*halfWidth)+.5:(y-foundation)/(.025/tint));
    colors.push(color.r,color.g,color.b);
    return index;
  };
  for(const side of [-1,1]) {
    const offset=side*halfWidth,start=positions.length/3;
    for(const [u,y] of face) point(u,y,offset,y===foundation?pier:wall);
    for(const index of faces) indices.push(start+index);
    for(const [i,[u,y]] of opening.entries()) {
      const angle=i*Math.PI/28, sideFace=offset+side*.00006;
      const color=i%5===0?capStone:coping;
      const index=point(u,y,sideFace,color);
      point(u+stoneWidth*Math.cos(angle),y+stoneWidth*Math.sin(angle),sideFace,color);
      if(i) indices.push(index-2,index-1,index,index,index-1,index+1);
    }
  }
  for(let i=0;i<face.length;i++) {
    const [u,y]=face[i],[v,h]=face[(i+1)%face.length];
    const onDeck=i<top.length-1,color=onDeck?coping:soffit;
    const a=point(u,y,-halfWidth,color,onDeck),b=point(v,h,-halfWidth,color,onDeck);
    const c=point(u,y,halfWidth,color,onDeck),d=point(v,h,halfWidth,color,onDeck);
    indices.push(a,b,c,b,d,c);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,new MeshStandardMaterial({map:masonry(),vertexColors:true,roughness:.96,side:DoubleSide}));
  mesh.name=name;
  addRails(props,at,deck,halfWidth,sections,railHeight,length);
  return mesh;
}

export const brokenBridgeEnds=[[.11214,-.33845],[.15075,-.39545]];
const brokenDeck=t=>.02021+.00487*Math.sin(Math.PI*t)**1.26;

export function makeBrokenBridge(props) {
  const bridge=makeStoneArch(brokenBridgeEnds,props,{
    name:'断桥单孔石拱',width:.00925,deck:brokenDeck,span:.00586,rise:.00422,spring:.01887,
    sections:15,railHeight:.00292,foundation:.0140,
  });
  const [[x,z],[a,b]]=brokenBridgeEnds,dx=a-x,dz=b-z;
  const length=Math.hypot(dx,dz), angle=-Math.atan2(dz,dx), gap=.0122;
  for(const t of [.25-gap/(4*length),.75+gap/(4*length)]) {
    props.add('box',abutmentStone,x+dx*t,.01699,z+dz*t,(length-gap)*.5,.00598,.00931,angle);
  }
  return bridge;
}

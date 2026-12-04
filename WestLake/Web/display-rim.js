import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace,
} from './vendor/three-r187.js';
import { noise, radius, smooth } from './landscape.js';

function textureOf(width,height,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d'), image=ctx.createImageData(width,height);
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    paint(i/width,j/height,image.data,(j*width+i)*4);
  }
  ctx.putImageData(image,0,0);
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function around(u,v,frequency,vertical) {
  // Fade the two sampling origins around the back of the continuous bands.
  const a=noise(u*frequency,v*vertical);
  if(u<.91) return a;
  return a+(noise((u-1)*frequency,v*vertical)-a)*smooth(.91,1,u);
}

function fracture(u,v) {
  const period=192, x=u*period+around(u,v,115,9)*.62, y=v*7.7+around(u,v,126,13)*.81;
  const column=Math.floor(x),row=Math.floor(y);
  let closest=Infinity,next=Infinity;
  for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
    const a=column+dx,b=row+dy;
    const stamp=((a%period)+period)%period;
    const ex=a+.14+.72*noise(stamp+41,b-5)-x;
    const ey=b+.14+.72*noise(stamp-13,b+27)-y;
    const d=ex*ex+ey*ey;
    if(d<closest) {next=closest;closest=d;}
    else if(d<next) next=d;
  }
  return Math.sqrt(next)-Math.sqrt(closest);
}

function stoneTexture() {
  return textureOf(2048,128,(u,v,data,i)=>{
    const coarse=around(u,v,153,7);
    const cells=around(u+.0017*coarse,v+.050*coarse,284,15);
    const chips=around(u,v,570,25);
    const grains=around(u,v,1046,60);
    const flecks=around(u,v,1600,107);
    const seam=smooth(.59,.77,cells)*(.22+.78*coarse);
    const joints=1-smooth(.018,.097,fracture(u,v));
    const tint=28*(coarse-.5)+23*(cells-.5)+15*(chips-.5)+13*(grains-.5)+12*(flecks-.5)-23*seam-15*joints;
    data[i]=146+tint;
    data[i+1]=135+tint;
    data[i+2]=126+tint*.94;
    data[i+3]=255;
  });
}

function woodTexture() {
  return textureOf(2048,128,(u,v,data,i)=>{
    const bevel=around(u,v,66,6);
    const grain=around(u,v+.028*bevel,13,55);
    const streak=around(u,v+.020*bevel,39,129);
    const pores=around(u,v,955,88);
    const tint=11*(bevel-.5)+13*(grain-.5)+8*(streak-.5)+6*(pores-.5);
    data[i]=134+tint;
    data[i+1]=110+tint*.90;
    data[i+2]=89+tint*.73;
    data[i+3]=255;
  });
}

function curvedTitle() {
  const canvas=document.createElement('canvas');
  canvas.width=1024;
  canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.font='600 93px "Songti SC", "PingFang SC", serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle='#b59c7b';
  for(const [letter,x] of [['杭',105],['州',300],['·',512],['西',727],['湖',920]]) {
    ctx.fillText(letter,x,69);
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  const positions=[],uv=[],indices=[];
  const segments=48;
  for(let i=0;i<=segments;i++) {
    const t=i/segments, theta=1.426+t*.294, r=.67931;
    const x=r*Math.cos(theta),z=r*Math.sin(theta);
    positions.push(x,-.0352,z,x,-.0066,z);
    uv.push(1-t,0,1-t,1);
    if(i) {
      const a=(i-1)*2;
      indices.push(a,a+1,a+2,a+2,a+1,a+3);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,new MeshStandardMaterial({map:texture,alphaTest:.38,roughness:.72,metalness:.16}));
  mesh.name='杭州 · 西湖 底座铭刻';
  return mesh;
}

export function addDisplayRim(root,edge) {
  const stoneMap=stoneTexture();
  const materials=[
    new MeshStandardMaterial({color:'#31453f',emissive:'#334840',emissiveIntensity:.17,roughness:.72}),
    new MeshStandardMaterial({color:'#a69570',metalness:.44,roughness:.39}),
    new MeshStandardMaterial({map:woodTexture(),roughness:.48}),
    new MeshStandardMaterial({color:'#8c9880',roughness:.92}),
    new MeshStandardMaterial({map:stoneMap,bumpMap:stoneMap,bumpScale:.00042,roughness:.94}),
    new MeshStandardMaterial({color:'#435a50',emissive:'#3e5449',emissiveIntensity:.20,roughness:.68}),
  ];
  const P=[],uv=[],indices=[],bands=[];
  const n=edge.length,stride=n+1;
  const straight=(r,y)=>[r,y,0];
  const grassFoot=[radius+.00012,0,-.00165], grassTop=[radius,0,0];
  const section=[
    [straight(.662,-.053),straight(.665,-.050),0],
    [straight(.665,-.050),straight(.677,-.048),5],
    [straight(.677,-.048),straight(.680,-.044),0],
    [straight(.680,-.044),straight(.680,-.0415),5],
    [straight(.680,-.0415),straight(.679,-.040),1],
    [straight(.679,-.040),straight(.679,-.005),2],
    [straight(.679,-.005),straight(.681,-.003),1],
    [straight(.681,-.003),straight(.681,-.0006),1],
    [straight(.681,-.0006),straight(.677,.003),1],
    [straight(.677,.003),straight(radius,.005),0],
    [straight(radius,.005),grassFoot,4],
    [grassFoot,grassTop,3],
  ];
  const append=(row,top,material)=>{
    const [r,y,dy]=row, [x,edgeY,z]=top;
    const level=row===grassFoot || row===grassTop ? edgeY+dy : y;
    P.push(x*(r/radius),level,z*(r/radius));
    return material===4?(level-.005)/.123 : material===2?(level+.040)/.035 : 0;
  };
  for(const [a,b,material] of section) {
    const start=P.length/3, first=indices.length;
    for(let i=0;i<=n;i++) uv.push(i/n,append(a,edge[i%n],material));
    for(let i=0;i<=n;i++) uv.push(i/n,append(b,edge[i%n],material));
    for(let i=0;i<n;i++) {
      const k=start+i,l=k+stride;
      indices.push(k,l,k+1,k+1,l,l+1);
    }
    bands.push([first,indices.length-first,material]);
  }
  const first=indices.length, center=P.length/3;
  P.push(0,-.053,0);
  uv.push(.5,.5);
  // Reuse the bottom rim positions. The centre fan faces down.
  for(let i=0;i<n;i++) indices.push(center,i,i+1);
  bands.push([first,indices.length-first,0]);

  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(P,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  for(const band of bands) geometry.addGroup(...band);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,materials);
  mesh.name='闭合岩壁与沙盘底座';
  root.add(mesh,curvedTitle());
}

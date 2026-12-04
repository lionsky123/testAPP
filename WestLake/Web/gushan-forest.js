import {
  CanvasTexture, Color, Float32BufferAttribute, MeshStandardMaterial, SRGBColorSpace,
} from './vendor/three-r187.js';
import { beam, noise, seeded, smooth } from './landscape.js';
import { gushanHill, gushanTrees } from './dike-layout.js';

const trunk=new Color('#665749');
const crownColors=['#566941','#63734b','#69794d','#556b46','#718052','#4d6345'].map(color=>new Color(color));
const forms=['woodlandCrownA','woodlandCrownB','woodlandCrownC'];
const x0=gushanHill.x,z0=gushanHill.z;
const width=gushanHill.step*(gushanHill.heights[0].length-1);
const depth=gushanHill.step*(gushanHill.heights.length-1);

function crownSpread(x,z) {
  // The crowns have irregular edges. Compensate for the gaps between branch
  // tips, with less spread where adjacent crowns already overlap on the ridge.
  const ridge=smooth(-.113,-.102,x)*(1-smooth(-.076,-.066,x))*(1-smooth(-.240,-.222,z));
  return 1.047-.031*ridge;
}

export function gushanCanopies(props,heightAt) {
  const random=seeded(13101);
  for(const [x,z,dx,dz,stem,mid,sx,sz,height,angle] of gushanTrees) {
    const ground=heightAt(x,z);
    props.add('trunk',trunk,x,ground+stem*.56,z,.00048,stem*1.12,.00047,angle,(random()-.5)*.17);
    const cx=x+dx,cz=z+dz;
    const crownBase=ground+mid-height*.29;
    beam(props,trunk,[x,ground+stem*.82,z],[cx,crownBase,cz],.00029,.00032);
    const bend=Math.max(sx,sz)*.24;
    beam(props,trunk,[x,ground+stem*.94,z],
      [cx+Math.cos(angle)*bend,crownBase+height*.10,cz-Math.sin(angle)*bend],.00022,.00024);
    const tint=crownColors[Math.floor(random()*crownColors.length)];
    const form=forms[Math.floor(random()*forms.length)];
    const spread=crownSpread(x,z);
    props.add(form,tint,cx,ground+mid,cz,sx*spread,height,sz*spread,angle);
  }
}

function hillTexture() {
  const canvas=document.createElement('canvas'),size=512;
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'), image=ctx.createImageData(size,size);
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const x=x0+i/size*width,z=z0+j/size*depth;
    const grass=noise(x*67,z*67)*.50+noise(x*152,z*152)*.24+noise(x*510,z*510)*.26;
    const grain=noise(x*1880,z*1880)*.72+noise(x*860,z*860)*.28;
    const tint=(grass-.5)*26+(grain-.5)*22;
    const k=(j*size+i)*4;
    image.data[k]=118+tint;
    image.data[k+1]=128+tint;
    image.data[k+2]=96+tint*.90;
    image.data[k+3]=255;
  }
  ctx.putImageData(image,0,0);
  const shadow=document.createElement('canvas');
  shadow.width=shadow.height=48;
  const stamp=shadow.getContext('2d'), gradient=stamp.createRadialGradient(24,24,6,24,24,23);
  gradient.addColorStop(0,'rgba(39,50,35,.21)');
  gradient.addColorStop(.48,'rgba(39,50,35,.14)');
  gradient.addColorStop(1,'rgba(39,50,35,0)');
  stamp.fillStyle=gradient;
  stamp.fillRect(0,0,48,48);
  for(const [x,z,dx,dz,,mid,sx,sz,,angle] of gushanTrees) {
    const px=(x+dx+mid*.31-x0)/width*size;
    const py=(z+dz-mid*.30-z0)/depth*size;
    const spread=crownSpread(x,z);
    const w=sx/width*size*1.52*spread,h=sz/depth*size*1.39*spread;
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(-angle*.65);
    ctx.drawImage(shadow,-w*.5,-h*.5,w,h);
    ctx.restore();
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

export function shadeGushanHill(mesh) {
  const positions=mesh.geometry.getAttribute('position'), uv=[];
  for(let i=0;i<positions.count;i++) {
    uv.push((positions.getX(i)-x0)/width,1-(positions.getZ(i)-z0)/depth);
  }
  mesh.geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  mesh.material=new MeshStandardMaterial({map:hillTexture(),roughness:.98});
}

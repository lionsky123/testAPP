import { BufferGeometry, Float32BufferAttribute } from './vendor/three-r187.js';
import { seeded } from './landscape.js';

function geometry(positions, colors, indices) {
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new Float32BufferAttribute(colors,3));
  if(indices) mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function tileRoof(sides,ridge,sweep) {
  const positions=[], colors=[], indices=[];
  const columns=sides===8?16:26, rows=9;
  const corner=i=>{
    const angle=(i+.5)*2*Math.PI/sides, radius=sides===4?Math.SQRT1_2:.502;
    return [Math.sin(angle)*radius,Math.cos(angle)*radius];
  };
  for(let side=0;side<sides;side++) {
    const [ax,az]=corner(side), [bx,bz]=corner(side+1), start=positions.length/3;
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
      const t=j/rows,u=i/columns, x=ax+(bx-ax)*u,z=az+(bz-az)*u;
      const y=(1-t)**1.95+sweep*t**3.6*Math.abs(2*u-1)**5;
      const ribs=(i%2)*.023*t, hip=(i===0||i===columns)?.042*t:0;
      positions.push(x*(ridge+(1-ridge)*t),y+ribs+hip,z*(.012+.988*t));
      const shade=.83+.12*(i%2)+.035*Math.cos(i*2.39+side)+.04*t;
      colors.push(shade,shade,shade*.985);
      if(i&&j) {
        const at=start+j*(columns+1)+i, prev=at-columns-1;
        indices.push(prev-1,prev,at-1,at-1,prev,at);
      }
    }
  }
  return geometry(positions,colors,indices);
}

function reedRoof(round) {
  const positions=[], colors=[], indices=[], random=seeded(round?1160:1161);
  const segments=round?84:68, rows=6, count=(segments+1)*(round?1:2);
  for(let j=0;j<=rows;j++) for(let i=0;i<count;i++) {
    const t=j/rows,u=(i%(segments+1))/segments, side=i<=segments?1:-1, angle=u*Math.PI*2;
    const fringe=t**6*(.020*Math.sin(u*357)+.012*Math.cos(u*751));
    const x=round?Math.cos(angle)*(.021+.479*t):(u-.5)*(.91+.09*t);
    const z=round?Math.sin(angle)*(.021+.479*t):side*(.010+.490*t);
    positions.push(x,(1-t)**1.13+fringe+.012*Math.sin(u*559),z);
    const shade=.77+.21*random()+.046*Math.sin(u*651);
    colors.push(shade,shade*.98,shade*.92);
    if(j&&i%(segments+1)) {
      const at=j*count+i, prev=at-count;
      indices.push(prev-1,prev,at-1,at-1,prev,at);
    }
  }
  return geometry(positions,colors,indices);
}

function leafSprays(drooping) {
  const positions=[], colors=[], random=seeded(drooping?6189:3120);
  const clusters=drooping?14:9, leaves=drooping?17:13;
  for(let spray=0;spray<clusters;spray++) {
    const angle=spray*2.39996,radius=.20+.25*random(), ox=Math.cos(angle),oz=Math.sin(angle);
    const bend=(random()-.5)*.11,reach=.66+.34*random();
    for(let leaf=0;leaf<leaves;leaf++) {
      const t=(leaf+random())/leaves;
      const r=drooping?radius*(.56+.61*Math.sin(t*2.0)):radius*(.65+.42*random());
      const sway=(random()-.5)*.22+bend*t, x=ox*r-oz*sway,z=oz*r+ox*sway;
      const y=drooping?.38-reach*t*.85+.11*random():(random()-.35)*.45-r*r;
      const width=.032+.036*random(),end=drooping?-.065-.051*random():(random()-.58)*.13;
      const lo=[x-oz*width,y,z+ox*width],hi=[x+oz*width,y+.019,z-ox*width];
      const tip=[x+ox*.064,y+end,z+oz*.064], join=[x+ox*.015,y+.018,z+oz*.015];
      positions.push(...lo,...join,...tip,...join,...hi,...tip);
      const shade=.66+.36*random();
      for(const tint of [.93,1.10,.86,1.10,1.04,.86]) colors.push(shade*tint,shade*tint,shade*tint*.96);
    }
  }
  return geometry(positions,colors);
}

function woodlandCrown(seed) {
  const positions=[], colors=[], indices=[], random=seeded(seed);
  const spokes=8, profile=[[-.42,.09],[-.29,.37],[-.01,.48],[.28,.36],[.47,.08]];
  const count=7;
  for(let lobe=0;lobe<count;lobe++) {
    const start=positions.length/3, angle=lobe*2.39996;
    const r=lobe===0?0:(.21+.081*random());
    const cx=Math.cos(angle)*r,cz=Math.sin(angle)*r;
    const cy=lobe===0?.10:-.12+random()*.28;
    const size=lobe===0?.73:.38+.21*random();
    for(const [j,[y,radius]] of profile.entries()) for(let i=0;i<spokes;i++) {
      const a=(i+(j%2)*.28)*2*Math.PI/spokes+angle;
      const scatter=.82+random()*.39;
      positions.push(cx+Math.cos(a)*radius*size*scatter,cy+y*size+.07*(random()-.5),
        cz+Math.sin(a)*radius*size*scatter);
      const shade=.60+.36*(y+.42)+.14*random();
      colors.push(shade,shade,shade*.97);
      if(j) {
        const a=start+(j-1)*spokes+i,b=start+(j-1)*spokes+(i+1)%spokes;
        indices.push(a,a+spokes,b,b,a+spokes,b+spokes);
      }
    }
    const tip=positions.length/3;
    positions.push(cx,cy+.50*size,cz);
    colors.push(.99,1,.97);
    for(let i=0;i<spokes;i++) indices.push(tip,tip-spokes+(i+1)%spokes,tip-spokes+i);
  }
  for(let i=0;i<84;i++) {
    const angle=i*2.39996, radius=.26+.21*random();
    const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
    const y=-.24+.47*random(),w=.026+.074*random();
    const at=positions.length/3, u=Math.cos(angle)*w,v=Math.sin(angle)*w;
    positions.push(x-v,y,z+u, x+u*.75,y+.045,z+v*.75, x+v,y-.027,z-u,
      x+u*1.31,y-.11*random(),z+v*1.31);
    const shade=.68+.33*random();
    colors.push(shade,shade,shade*.94,shade*1.05,shade*1.05,shade,shade*.87,shade*.90,shade*.85,shade,shade,shade*.97);
    indices.push(at,at+1,at+3,at+3,at+1,at+2);
  }
  return geometry(positions,colors,indices);
}

export function islandPrototypes() {
  return [
    ['octagonalTiles',tileRoof(8,.027,.30)],
    ['squareTiles',tileRoof(4,.15,.22)],
    ['hallTiles',tileRoof(4,.86,.22)],
    ['templeTiles',tileRoof(4,.42,.30)],
    ['reedGable',reedRoof(false)],
    ['reedCone',reedRoof(true)],
    ['droopingSprays',leafSprays(true)],
    ['islandLeaves',leafSprays(false)],
    ['woodlandCrownA',woodlandCrown(3573)],
    ['woodlandCrownB',woodlandCrown(8574)],
    ['woodlandCrownC',woodlandCrown(1125)],
  ];
}

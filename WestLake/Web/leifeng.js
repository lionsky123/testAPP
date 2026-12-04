import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from './vendor/three-r187.js';
import { groundHeight, noise } from './landscape.js';

const scale = .031;
const panelAngle = Math.PI/4;
const cornerAngle = panelAngle/2;
const apothem = Math.cos(cornerAngle);
const halfSide = Math.sin(cornerAngle);
const footing = new Color('#6e716b');
const stone = new Color('#898a83');
const paleStone = new Color('#a9a69a');
const wall = new Color('#84786b');
const wood = new Color('#88493b');
const darkWood = new Color('#65463c');
const windowShade = new Color('#4c4841');
const slate = new Color('#343337');
const brass = new Color('#947140');
const gold = new Color('#b38f4f');

const stories = [
  {floor:.245, terrace:.932, core:.546, posts:.794, eave:.765, roof:1.010, rise:.232, inner:.48},
  {floor:.926, terrace:.642, core:.453, posts:.548, eave:1.174, roof:.753, rise:.156, inner:.410},
  {floor:1.279, terrace:.577, core:.407, posts:.491, eave:1.519, roof:.683, rise:.152, inner:.367},
  {floor:1.626, terrace:.520, core:.367, posts:.441, eave:1.859, roof:.624, rise:.149, inner:.332},
  {floor:1.960, terrace:.475, core:.331, posts:.400, eave:2.188, roof:.610, rise:.453, inner:.028},
];

function makeRoofs() {
  const positions = [], indices = [], colors = [];
  const tint = new Color();
  const tiles = 18, rows = 11;
  for (const {eave,roof,rise,inner} of stories) for (let face=0;face<8;face++) {
    const a = face*panelAngle+cornerAngle, b = a+panelAngle;
    const start = positions.length/3, stride = tiles+1;
    for (let row=0;row<=rows+1;row++) for (let i=0;i<=tiles;i++) {
      const t = Math.min(1,row/rows), u = i/tiles;
      const corner = Math.abs(2*u-1)**4;
      const radius = inner+(roof-inner)*t + .034*t**5*corner;
      const rib = (.012+.015*(1-t))*corner;
      const y = eave+rise*(1-t)**1.62 + .076*t**4*corner + rib - (row>rows ? .027 : 0);
      const x = Math.sin(a)*(1-u)+Math.sin(b)*u;
      const z = Math.cos(a)*(1-u)+Math.cos(b)*u;
      positions.push(radius*x,y,radius*z);
      const litTile = .77+.11*(i%2)+.16*noise(face*11+i,row*1.5)+.09*noise(face*5,i*.5);
      tint.copy(slate).multiplyScalar(row>rows ? .67 : litTile+.32*corner+.040*t);
      colors.push(tint.r,tint.g,tint.b);
      if (row && i<tiles) {
        const v = start+(row-1)*stride+i;
        indices.push(v,v+stride,v+1,v+1,v+stride,v+stride+1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const roof = new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.93,side:DoubleSide}));
  roof.name = '雷峰塔五重飞檐';
  return roof;
}

export function addLeifengPagoda(root, props, x, z) {
  const grade = [groundHeight(x,z)];
  for (let i=0;i<8;i++) {
    grade.push(groundHeight(x+scale*Math.sin(i*panelAngle),z+scale*Math.cos(i*panelAngle)));
  }
  const y = Math.min(Math.max(...grade)-.001,grade[0]+.004);
  const buried = (Math.min(...grade)-y)/scale-.05;
  const part = (kind,tint,px,py,pz,sx,sy,sz,rotation=0) =>
    props.add(kind,tint,x+scale*px,y+scale*py,z+scale*pz,scale*sx,scale*sy,scale*sz,rotation);
  const octagon = (tint,radius,bottom,top) =>
    part('octagon',tint,0,(bottom+top)/2,0,radius*2,top-bottom,radius*2,cornerAngle);
  const wallPart = (kind,tint,angle,along,height,normal,width,h,depth) =>
    part(kind,tint,along*Math.cos(angle)+normal*Math.sin(angle),height,
      -along*Math.sin(angle)+normal*Math.cos(angle),width,h,depth,angle);

  octagon(footing,1.034,buried,.051);
  octagon(stone,1.038,.050,.084);
  octagon(paleStone,1.044,.083,.114);
  octagon(stone,.988,.113,.199);
  octagon(paleStone,1.008,.198,.245);
  for(let face=0;face<8;face+=2) {
    const angle=(face+1)*panelAngle;
    const bottom = Math.min(.15,(groundHeight(x+1.16*scale*Math.sin(angle),z+1.16*scale*Math.cos(angle))-y)/scale);
    for(let step=0;step<5;step++) {
      const depth=.25-.041*step;
      const top=bottom+(.245-bottom)*(step+1)/5;
      wallPart('box',step%2 ? stone : paleStone,angle,0,(bottom+top)/2,.891+depth/2,.286,top-bottom,depth);
      for(const side of [-1,1]) wallPart('box',stone,angle,side*.153,top+.013,.890+depth/2,.025,.034,depth);
    }
  }

  for (const [level,{floor,terrace,core,posts,eave,roof}] of stories.entries()) {
    octagon(stone,terrace+.016,floor-.023,floor+.024);
    octagon(paleStone,terrace,floor+.024,floor+.049);
    octagon(wall,core,floor+.040,eave+.105);
    octagon(darkWood,posts,floor+(eave-floor)*.93,eave+.045);
    for (let face=0;face<8;face++) {
      const angle = (face+1)*panelAngle;
      const coreLine = core*apothem;
      const postLine = posts*apothem;
      const railLine = (terrace-.021)*apothem;
      const galleryHeight = eave-floor;
      for (const side of [-.63,.63]) {
        wallPart('column',wood,angle,side*posts*halfSide,floor+galleryHeight*.55,
          postLine,level===0 ? .041 : .028,galleryHeight*.96,.032);
      }
      for (const slot of [-1,0,1]) {
        const trim = core*.158, tall = galleryHeight*(level===0 ? .56 : .45);
        wallPart('box',level===0 ? wood : paleStone,angle,slot*core*.203,
          floor+galleryHeight*.49,coreLine,trim,tall,.018);
        wallPart('box',windowShade,angle,slot*core*.203,
          floor+galleryHeight*.49,coreLine+.009,trim*.68,tall*.82,.009);
      }

      // Leave a gap at the head of the stairs on the ground terrace.
      const ends = level===0 && face%2===0 ? [[-1,-.44],[.44,1]] : [[-1,1]];
      const half = (terrace-.021)*halfSide;
      const height = level===0 ? .115 : .071;
      for (const [left,right] of ends) {
        wallPart('box',paleStone,angle,(left+right)*half/2,
          floor+height+.043,railLine,(right-left)*half,.024,.023);
        wallPart('box',stone,angle,(left+right)*half/2,
          floor+.056,railLine,(right-left)*half,.016,.029);
        for (let post=0;post<=4;post++) {
          wallPart('box',paleStone,angle,(left+(right-left)*post/4)*half,
            floor+.043+height*.5,railLine,.020,height,.023);
        }
      }
      const tip = angle-cornerAngle, edge = roof+.03;
      part('column',brass,Math.sin(tip)*edge,eave+.036,Math.cos(tip)*edge,.018,.044,.018);
    }
  }

  // Gilded finial above the tall crown roof, with a stepped collar and pearl.
  part('octagon',brass,0,2.647,0,.149,.033,.149,cornerAngle);
  part('octagon',gold,0,2.683,0,.113,.037,.113,cornerAngle);
  part('spire',brass,0,2.785,0,.109,.205,.109,cornerAngle);
  part('column',gold,0,2.915,0,.025,.143,.025);
  for (const [height,width] of [[2.772,.089],[2.827,.065],[2.868,.043]]) {
    part('column',gold,0,height,0,width,.019,width);
  }
  part('canopy',gold,0,2.989,0,.056,.057,.056);
  part('column',gold,0,3.032,0,.018,.043,.018);
  part('shrub',gold,0,3.062,0,.066,.093,.066);

  const roofs = makeRoofs();
  roofs.position.set(x,y,z);
  roofs.scale.setScalar(scale);
  root.add(roofs);
}

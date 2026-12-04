import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace,
} from './vendor/three-r187.js';
import { addGround, beam, curve, fishPond, groundHeight, lakeLevel, lotusPond, noise, radius, seeded, shoreDistance, smooth, terrainEdge, triangulateFootprint } from './landscape.js';
import { lingyinTerraces, lotusGarden, precinctGroves } from './shore-layout.js';
import { makeWater } from './water.js';
import { addLeifengPagoda } from './leifeng.js';
import { addBaochuPagoda } from './baochu.js';
import { addNorthLakeLandmarks } from './dike-landmarks.js';
import { addThreePools } from './three-pools.js';
import { groveCounts } from './scenery-fit.js';
import { fishBridge, precincts, signs, willowsWalk } from './scenic-sites.js';
import { addPrecinctArchitecture } from './precinct-architecture.js';
import { islandPrototypes } from './lake-island-forms.js';
import { addLakeIslands } from './lake-islands.js';
import { addNanping } from './nanping-landmarks.js';
import { nanpingTrees } from './nanping-layout.js';
import { addDisplayRim } from './display-rim.js';

const paint = value => new Color(value);
const pathStone = paint('#aaa894');
const earth = paint('#89785b');
const timber = paint('#773d30');
const paper = paint('#b4ad97');
const stone = paint('#9b9b8e');
const roofTile = paint('#33393a');
const ridge = paint('#747670');
const treeBark = paint('#675238');
const willow = ['#587744','#688451','#6d8654','#72895b','#476745'].map(paint);
const forest = ['#4f6b50','#536c48','#668060','#75865b','#3d5d49','#748758'].map(paint);
const blossoms = ['#ab857c','#986f70','#b79b82'].map(paint);
const crownShadow = new Color(), crownLight = new Color();

function hipRoof() {
  const rings = [[1,1,.08],[.90,.87,.18],[.76,.70,.37],[.55,.43,.65],[.36,.19,.86],[.26,.055,1]];
  const positions=[], indices=[], colors=[];
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const tiles=12, stride=tiles+1;
  for(const [side,[ax,az]] of corners.entries()) {
    const [bx,bz]=corners[(side+1)%4], begin=positions.length/3;
    for(const [row,[x,z,h]] of rings.entries()) for(let i=0;i<=tiles;i++) {
      const t=i/tiles, corner=Math.abs(2*t-1)**4;
      positions.push(x*(ax+(bx-ax)*t),h+.18*corner*(1-row/(rings.length-1)),z*(az+(bz-az)*t));
      const shade=.85+.13*corner+.068*(i%2)+.04*Math.sin(i*23+row+side);
      colors.push(shade,shade,shade);
      if(row&&i<tiles) {
        const low=begin+(row-1)*stride+i, high=low+stride;
        indices.push(low,high,low+1,low+1,high,high+1);
      }
    }
  }
  const cap=positions.length/3;
  for(const [x,z] of corners) {positions.push(.26*x,1,.055*z); colors.push(.90,.90,.90);}
  indices.push(cap,cap+2,cap+1,cap,cap+3,cap+2);
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

function groveCrown() {
  const positions=[], indices=[], tints=[];
  const segments=8;
  const rings=[[-.48,.06],[-.32,.35],[.02,.49],[.30,.38],[.47,.12],[.49,.001]];
  for(const [j,[y,r]] of rings.entries()) for(let i=0;i<segments;i++) {
    const angle=(i+j%2*.34)*Math.PI*2/segments, size=r*(.89+.13*noise(i+2,j+3));
    positions.push(size*Math.cos(angle),y+.041*Math.sin(i*71+j*2),size*Math.sin(angle));
    const c=.67+.41*(y+.48)+.12*noise(i,j);
    tints.push(c,c,c);
    if(j) {
      const a=(j-1)*segments+i, b=(j-1)*segments+(i+1)%segments;
      indices.push(a,a+segments,b,b,a+segments,b+segments);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(tints,3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function roundedFoliage() {
  const geometry = new IcosahedronGeometry(.5,0);
  const vertices = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  for(let i=0;i<vertices.count;i++) normals.setXYZ(i,2*vertices.getX(i),2*vertices.getY(i),2*vertices.getZ(i));
  return geometry;
}

function sweptRoof() {
  const positions=[], shades=[], indices=[];
  const columns=7, rows=7;
  for(let face=0;face<8;face++) {
    const a=(face+.5)*Math.PI/4, b=a+Math.PI/4, start=positions.length/3;
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
      const t=j/rows,u=i/columns,tip=Math.abs(u*2-1)**5;
      const r=.033+.457*t+.016*t**3*tip;
      const y=(1-t)**1.7+.25*t**4*tip;
      positions.push(r*(Math.sin(a)*(1-u)+Math.sin(b)*u),y,r*(Math.cos(a)*(1-u)+Math.cos(b)*u));
      const tint=.75+.23*tip+.09*(i%2)+.055*noise(face*7+i,j);
      shades.push(tint,tint,tint);
      if(j&&i<columns) {
        const c=start+(j-1)*(columns+1)+i,d=c+columns+1;
        indices.push(c,d,c+1,c+1,d,d+1);
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(shades,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

function willowLeaves() {
  const positions=[], colors=[], indices=[];
  const rand=seeded(720);
  for(let branch=0;branch<11;branch++) {
    const a=branch*2.399963, r=.17+rand()*.29, start=positions.length/3;
    for(let j=0;j<6;j++) {
      const t=j/5;
      const distance=r*(.45+.70*Math.sin(t*1.9)), y=.36-t*(.66+rand()*.16);
      const width=(.02+.06*Math.sin(Math.PI*t))*(j%2 ? .65 : 1);
      positions.push(Math.cos(a)*distance-Math.sin(a)*width,y,Math.sin(a)*distance+Math.cos(a)*width,
        Math.cos(a)*distance+Math.sin(a)*width,y,Math.sin(a)*distance-Math.cos(a)*width);
      const shade=.58+.40*rand();
      colors.push(shade,shade,shade,shade*.87,shade*.91,shade*.85);
      if(j) {
        const v=start+j*2;
        indices.push(v-2,v-1,v,v,v-1,v+1);
      }
    }
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);mesh.computeVertexNormals();
  return mesh;
}

function koiShape() {
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    .50,.022,0, .24,.082,-.12, .19,.081,.12, -.25,.040,-.058, -.25,.040,.058,
    -.51,.009,-.105, -.43,.018,.003, -.51,.009,.102, .26,.113,0,
  ],3));
  geometry.setIndex([0,1,8,0,8,2,1,3,8,3,4,8,4,2,8,3,5,6,3,6,4,4,6,7]);
  geometry.computeVertexNormals();
  return geometry;
}

class Props {
  constructor() {
    const islandForms=islandPrototypes();
    this.doubleSided=new Set(['roof','sweptRoof','willowLeaves','koi',...islandForms.map(([name])=>name)]);
    this.entries = new Map([
      ...islandForms.map(([name,geometry])=>[name,[geometry]]),
      ['box', [new BoxGeometry(1,1,1)]],
      ['trunk', [new CylinderGeometry(.34,.50,1,6)]],
      ['column', [new CylinderGeometry(.50,.50,1,8)]],
      ['canopy', [new IcosahedronGeometry(.5,1)]],
      ['shrub', [new IcosahedronGeometry(.5,0)]],
      ['groveCrown', [groveCrown()]],
      ['foliage', [roundedFoliage()]],
      ['sweptRoof', [sweptRoof()]],
      ['willowLeaves', [willowLeaves()]],
      ['koi', [koiShape()]],
      ['roof', [hipRoof()]],
      ['octagon', [new CylinderGeometry(.5,.5,1,8)]],
      ['octEaves', [new CylinderGeometry(.15,.5,1,8,1,true,Math.PI/8)]],
      ['spire', [new CylinderGeometry(.02,.50,1,8)]],
    ]);
    this.object = new Object3D();
  }
  add(kind, color, x, y, z, sx, sy, sz, angle=0, lean=0) {
    const entry = this.entries.get(kind);
    this.object.position.set(x,y,z);
    this.object.rotation.set(0,angle,lean);
    this.object.scale.set(sx,sy,sz);
    this.object.updateMatrix();
    entry.push([this.object.matrix.clone(),color.clone()]);
  }
  mount(root) {
    for (const [kind,[geometry,...instances]] of this.entries) {
      if (!instances.length) continue;
      const material = new MeshStandardMaterial({ roughness:.82, vertexColors:geometry.hasAttribute('color') });
      if (this.doubleSided.has(kind)) material.side = DoubleSide;
      const mesh = new InstancedMesh(geometry,material,instances.length);
      instances.forEach(([m,c],i) => { mesh.setMatrixAt(i,m); mesh.setColorAt(i,c); });
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
  }
}

function tree(props, random, x, y, z, s, style) {
  const f = style === 'willow' ? 1.18 : 1;
  const colors = style === 'willow' ? willow : (style === 'blossom' ? blossoms : forest);
  const leaves = colors[Math.floor(random()*colors.length)];
  const a = random()*6.28;
  props.add('trunk',treeBark,x,y+s*.34,z,s*.16,s*.69,s*.16,a,(random()-.5)*.24);
  crownShadow.copy(leaves).multiplyScalar(.79);
  crownLight.copy(leaves).multiplyScalar(1.13);
  props.add('canopy',crownShadow,x,y+s*.83,z,s*f,s*.85,s*.91,a);
  for (let i=0;i<3;i++) {
    const angle = a+i*2.09, rad=s*(.16+random()*.10);
    const offset = style === 'willow' ? -.16 : .06;
    props.add('canopy',i===1?crownLight:leaves,x+Math.cos(angle)*rad,
      y+s*(.95+offset+random()*.21),z+Math.sin(angle)*rad,
      s*.68,s*(.67+random()*.23),s*.64,angle);
  }
}

function groveTree(props,random,x,y,z,size,atWater) {
  const palette = atWater ? willow : forest;
  const leaves = palette[Math.floor(random()*palette.length)];
  const angle = random()*2*Math.PI;
  const height = size*(.87+random()*.40);
  props.add('trunk',treeBark,x,y+height*.33,z,size*.14,height*.68,size*.14,angle);
  crownShadow.copy(leaves).multiplyScalar(.89);
  props.add('groveCrown',crownShadow,x,y+height*.70,z,size,height*.83,size*.91,angle);
  for (const offset of [-1,1]) {
    const dx=offset*Math.cos(angle)*size*.235, dz=offset*Math.sin(angle)*size*.235;
    props.add('foliage',leaves,x+dx,y+height*(.92+random()*.10),z+dz,size*.77,height*.64,size*.80,angle);
  }
}

function pavilion(props,x,y,z,size,angle=0,hall=false,depth=1) {
  const s = size, width = hall ? 1.65 : 1;
  const part = (kind,color,dx,dy,dz,sx,sy,sz) => {
    props.add(kind,color,x+s*(dx*Math.cos(angle)+dz*depth*Math.sin(angle)),y+s*dy,
      z+s*(-dx*Math.sin(angle)+dz*depth*Math.cos(angle)),s*sx,s*sy,s*sz*depth,angle);
  };
  part('box',stone,0,.06,0,width*1.04,.12,.90);
  if (hall) part('box',paper,0,.32,0,width*.84,.44,.63);
  for (const i of [-1,1]) for (const j of [-1,1]) part('column',timber,i*width*.36,.35,j*.31,.078,.57,.078);
  part('box',timber,0,.600,0,width*.84,.100,.73);
  part('roof',roofTile,0,.64,0,width*.64,.29,.53);
  part('box',ridge,0,.923,0,width*.45,.038,.045);
  if (!hall) {
    part('roof',roofTile,0,.90,0,.38,.16,.31);
    part('box',ridge,0,1.08,0,.34,.044,.049);
  }
}

function ribbon(root, track, width, sampleHeight, shade, underside, steps=180) {
  const positions=[], indices=[], colors=[];
  const c=new Color(), rings=underside ? 4 : 2;
  for (let i=0;i<=steps;i++) {
    const t=i/steps, p=track.getPointAt(t), direction=track.getTangentAt(t);
    const top=sampleHeight(p,t);
    for (let j=0;j<rings;j++) {
      const offset = ((j===0||j===3)?-1:1)*width*.5;
      const x=p.x-direction.z*offset, z=p.z+direction.x*offset;
      const y=j<2 ? top : underside(p,t,top);
      positions.push(x,y,z);
      c.copy(j<2?shade:earth).multiplyScalar(.91+.16*noise(p.x*144,p.z*144));
      colors.push(c.r,c.g,c.b);
      if (i===steps || j===rings-1 && !underside) continue;
      const a=i*rings+j, b=i*rings+(j+1)%rings;
      indices.push(a,b,a+rings,a+rings,b,b+rings);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setIndex(indices); geo.computeVertexNormals();
  const mesh = new Mesh(geo,new MeshStandardMaterial({vertexColors:true,roughness:.88,side:DoubleSide}));
  root.add(mesh);
  return mesh;
}

const southPark = curve([[-.196,.413],[-.120,.446],[-.042,.459],[.036,.463],[.112,.462]]);
const leifengWalk = curve(southPark.getSpacedPoints(78).filter(p=>p.x>=-.096).map(p=>[p.x,p.z]));
const parks = [
  curve([[-.260,-.529],[-.324,-.423],[-.316,-.326],[-.347,-.255],[-.363,-.208],[-.356,-.137]]),
  southPark,
  curve([[.419,.290],[.416,.264],[.421,.231],[.415,.202],[.411,.160],[.421,.098]]),
  curve([[.446,.047],[.450,-.019],[.459,-.102],[.458,-.203],[.443,-.281],[.400,-.367]]),
  curve([[.161,-.414],[.183,-.467],[.194,-.506],[.165,-.536],[.093,-.545],[.025,-.534]]),
];
const hillsTower = [[.098,.500],[-.100,-.527]];

function bridgeRails(props,track,deck,width,sections,tint,postHeight,postWidth) {
  for (const side of [-1,1]) {
    let previous = null;
    for (let i=0;i<=sections;i++) {
      const t=.035+.93*i/sections;
      const p=track.getPointAt(t), d=track.getTangentAt(t);
      const x=p.x-d.z*width*.5*side, z=p.z+d.x*width*.5*side;
      const y=deck(t);
      props.add('box',tint,x,y+postHeight*.5,z,postWidth,postHeight,postWidth,-Math.atan2(d.z,d.x));
      const rail = [x,y+postHeight*.83,z];
      if (previous) {
        beam(props,tint,previous,rail,postWidth*.70,postHeight*.21);
        const lower = point => [point[0],point[1]-postHeight*.46,point[2]];
        beam(props,tint,lower(previous),lower(rail),postWidth*.57,postHeight*.17);
      }
      previous=rail;
    }
  }
}

function gardenStructure(root,name,polygons,top,bottom,tint) {
  const positions = [], indices = [];
  for (const polygon of polygons) {
    const grid = triangulateFootprint(polygon,.012);
    const offset = positions.length/3;
    for (const [x,z] of grid.points) positions.push(x,top,z);
    for (const index of grid.indices) indices.push(offset+index);
    for (const ring of polygon) for (let i=0;i<ring.length;i++) {
      const [x,z] = ring[i], [nextX,nextZ] = ring[(i+1)%ring.length];
      const start = positions.length/3;
      positions.push(x,top,z,nextX,top,nextZ,x,bottom,z,nextX,bottom,nextZ);
      indices.push(start,start+1,start+2,start+2,start+1,start+3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry,new MeshStandardMaterial({color:tint,roughness:.85,side:DoubleSide}));
  mesh.name = name;
  root.add(mesh);
}

function addLotusGarden(root,props) {
  const random = seeded(1939);
  const water = lotusPond.level;
  const platform = .0210;
  gardenStructure(root,'曲院风荷石台',lotusGarden.platforms,platform,water-.002,stone);
  gardenStructure(root,'曲院风荷折桥',lotusGarden.deck,.0193,.0182,paint('#ac6a49'));
  gardenStructure(root,'曲院风荷栏杆',lotusGarden.rails,.0208,.0191,timber);
  for (const [x,z] of [[-.327,-.153],[-.319,-.171],[-.309,-.159],[-.297,-.159],[-.288,-.170],[-.279,-.169]]) {
    props.add('column',timber,x,water+.0006,z,.0012,.006,.0012);
  }

  // The two north halls and the southwest covered corridor follow the stone pads.
  pavilion(props,-.292,platform,-.196,.012,.14,true);
  pavilion(props,-.271,platform,-.199,.0073,1.39,true);
  pavilion(props,-.329,platform,-.143,.0105,1.32,true,.70);
  const x = -.2745, z = -.1760;
  props.add('octagon',stone,x,platform+.0005,z,.010,.001,.010);
  for (let i=0;i<8;i++) {
    const angle = i*Math.PI/4;
    props.add('column',timber,x+.0039*Math.cos(angle),platform+.0029,z+.0039*Math.sin(angle),
      .0007,.005,.0007);
  }
  props.add('octagon',timber,x,platform+.0055,z,.0105,.0011,.0105);
  props.add('octEaves',roofTile,x,platform+.0079,z,.012,.005,.012,Math.PI/8);
  props.add('spire',ridge,x,platform+.011,z,.002,.0018,.002);

  const leaves = ['#4b7440','#6d8f42','#557f4b','#89a056'].map(paint);
  for (const [leafX,leafZ] of lotusGarden.leaves) {
    const size = .0011+random()*.0016;
    props.add('column',leaves[Math.floor(random()*leaves.length)],leafX,water+.0005,leafZ,
      size,.00032,size*.89,random()*2*Math.PI);
  }
  const flowers = ['#e5879b','#f0aeb6','#d66d8f'].map(paint);
  for (const [bloomX,bloomZ] of lotusGarden.blooms) {
    const tint = flowers[Math.floor(random()*flowers.length)];
    const height = water+.001+random()*.00065;
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      props.add('shrub',tint,bloomX+dx*.00034,height,bloomZ+dz*.00034,.0011,.00075,.0011);
    }
    props.add('shrub',paper,bloomX,height+.00026,bloomZ,.00065,.00052,.00065);
  }

  for (const [outer] of lotusPond.polygons) {
    const outline = curve(outer,true);
    const count = Math.round(outline.getLength()/.0037);
    for (let i=0;i<count;i++) {
      const p = outline.getPointAt((i+random()*.38)/count);
      const size = .0015+random()*.0018;
      props.add('shrub',stone,p.x,Math.max(water,groundHeight(p.x,p.z))+.00035,p.z,
        size,size*.55,size*.81,random()*Math.PI);
    }
  }
  for (const [x,z,s] of [[-.347,-.182,.011],[-.340,-.151,.008],[-.341,-.135,.011],
    [-.354,-.112,.009],[-.327,-.104,.010],[-.308,-.100,.008],[-.280,-.100,.010],
    [-.275,-.114,.009],[-.288,-.138,.010],[-.262,-.148,.012],[-.253,-.167,.009],
    [-.257,-.190,.009],[-.286,-.205,.012],[-.319,-.201,.008]]) {
    tree(props,random,x,groundHeight(x,z),z,s,'willow');
  }
}

function shoreStones(props,outline,random,spacing,size,level=lakeLevel) {
  const coast=curve(outline,true);
  const count=Math.ceil(coast.getLength()/spacing);
  const gray=paint('#959387'), dark=paint('#787c71');
  for(let i=0;i<count;i++) {
    const t=(i+.30*random())/count, p=coast.getPointAt(t);
    const w=size*(.65+.7*random());
    props.add('shrub',i%4===0?dark:gray,p.x,level+w*.29,p.z,w,w*.57,w*.77,random()*Math.PI);
  }
}

function scenicPrecincts(root,props) {
  addNanping(root,props,ribbon);
  addPrecinctArchitecture(root,props);
  buildFishGarden(root,props);
  buildWillowGarden(root,props);
}

function gardenWillow(props,random,x,z,size) {
  const y=groundHeight(x,z), angle=random()*2*Math.PI;
  const shade=willow[Math.floor(random()*willow.length)];
  props.add('trunk',treeBark,x,y+size*.34,z,size*.10,size*.69,size*.10,angle,.16);
  props.add('foliage',shade,x,y+size*.79,z,size*.84,size*.49,size*.72,angle);
  props.add('willowLeaves',shade,x,y+size*.73,z,size*1.13,size*.85,size*.95,angle);
  props.add('willowLeaves',willow[2],x+size*.12,y+size*.66,z-size*.09,size*.82,size*.73,size*.78,angle+1.1);
}

function floweringShrub(props,random,x,z,size) {
  const y=groundHeight(x,z)+size*.23;
  const stems=paint('#586c42'), flowers=paint('#9d606c');
  props.add('foliage',stems,x,y,z,size,size*.73,size*.89,random()*6);
  for(let i=0;i<6;i++) {
    const a=random()*6.2832, r=size*.39*random();
    props.add('shrub',flowers,x+Math.cos(a)*r,y+size*(.19+random()*.14),z+Math.sin(a)*r,
      size*.22,size*.17,size*.19,a);
  }
}

function insideOutline(x,z,outline) {
  let inside=false;
  for(let i=0,j=outline.length-1;i<outline.length;j=i++) {
    const [ax,az]=outline[i],[bx,bz]=outline[j];
    if((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax) inside=!inside;
  }
  return inside;
}

function buildFishGarden(root,props) {
  const random=seeded(40537), rock=paint('#a5a291'), rail=paint('#bfbba9');
  const level=fishPond.level, outline=fishPond.polygons[0][0];
  const heights=[.0212,.0208,.0206,.0206,.0207,.0208,.0210];
  const crossings=fishBridge.map(([x,z],i)=>[x,heights[i],z]);
  for(let i=1;i<crossings.length;i++) {
    const a=crossings[i-1], b=crossings[i];
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    const heading=-Math.atan2(dz,dx), width=.0035;
    beam(props,rock,a,b,width,.00085);
    props.add('box',rock,a[0],a[1],a[2],width,.00085,width,heading);
    const track=curve([[a[0],a[2]],[b[0],b[2]]]);
    bridgeRails(props,track,t=>a[1]+(b[1]-a[1])*t,width*.86,Math.max(2,Math.round(length/.003)),
      rail,.00195,.00062);
    const foot=(a[1]+b[1])*.5-level+.0014;
    props.add('column',rock,(a[0]+b[0])/2,level-.0014+foot*.5,(a[2]+b[2])/2,
      .00123,foot,.00125,heading);
  }
  const approach=curve([[-.312,.338],[-.305,.324],[-.300,.315],[-.291,.306],[-.281,.309],[-.275,.318],[-.284,.328],fishBridge[0]]);
  ribbon(root,approach,.0031,p=>Math.max(.0208,groundHeight(p.x,p.z)+.00085),pathStone,undefined,56);
  shoreStones(props,outline,random,.0034,.0025,level);
  const edge=curve(outline,true);
  const samples=38;
  for(let i=0;i<samples;i++) {
    const t=(i+random()*.30)/samples, p=edge.getPointAt(t), tangent=edge.getTangentAt(t);
    let x=p.x-tangent.z*.004,z=p.z+tangent.x*.004;
    if(insideOutline(x,z,outline)) {x=p.x+tangent.z*.004; z=p.z-tangent.x*.004;}
    if(i%4===0) groveTree(props,random,x,groundHeight(x,z),z,.0057,true);
    else floweringShrub(props,random,x,z,.0030+random()*.0026);
  }
  for(let i=0;i<12;i++) {
    const a=i*2*Math.PI/12;
    floweringShrub(props,random,-.291+Math.sin(a)*.015,.315+Math.cos(a)*.013,.0028+random()*.0025);
  }
  const groups=[[-.281,.339,18],[-.266,.344,16],[-.247,.334,21],[-.239,.341,24],[-.254,.351,12]];
  const koi=['#d5471e','#ec6d2e','#de9b3e','#e1a76c'].map(paint);
  for(const [x,z,count] of groups) for(let i=0;i<count;i++) {
    const px=x+(random()-.5)*.014,pz=z+(random()-.5)*.013;
    if(!insideOutline(px,pz,outline))continue;
    const scale=.0011+random()*.0015;
    props.add('koi',koi[i%4],px,level+.00016+random()*.00009,pz,scale,scale,scale,random()*6.283);
  }
}

function buildWillowGarden(root,props) {
  const random=seeded(49411), road=curve(willowsWalk), dust=paint('#9e987f');
  ribbon(root,road,.0032,p=>Math.max(.0184,groundHeight(p.x,p.z)+.0007),dust,undefined,80);
  const eastWalk=curve([[.417,.2894],[.416,.307],[.411,.324],[.423,.343],[.424,.359],[.415,.379]]);
  ribbon(root,eastWalk,.0026,p=>groundHeight(p.x,p.z)+.00085,pathStone,undefined,45);
  const waterfront=curve([[.243,.234],[.242,.246],[.239,.259],[.239,.274],[.241,.293],[.244,.314],[.249,.327]]);
  ribbon(root,waterfront,.0033,p=>Math.max(.0178,groundHeight(p.x,p.z)+.00076),stone,undefined,70);
  for(let i=1;i<24;i++) {
    const t=i/24, p=road.getPointAt(t), tangent=road.getTangentAt(t);
    if(t>.76&&t<.94)continue;
    const s=(i%3===0?-1:1)*(.0034+random()*.0028);
    const x=p.x-tangent.z*s,z=p.z+tangent.x*s;
    gardenWillow(props,random,x,z,.008+random()*.005);
  }
  for(let i=1;i<16;i++) {
    const t=i/16,p=waterfront.getPointAt(t);
    if(Math.abs(p.z-.243)<.005||Math.abs(p.z-.288)<.005)continue;
    gardenWillow(props,random,p.x+.0038,p.z,.0075+random()*.0048);
  }
  for(const [x,z] of [[.370,.253],[.376,.244],[.382,.260],[.387,.249],[.393,.254],
    [.398,.244],[.390,.237],[.403,.247],[.397,.278],[.402,.291],[.413,.285],[.421,.297]]) {
    floweringShrub(props,random,x,z,.0042+random()*.0028);
  }
  gardenWillow(props,random,.395,.257,.0105);
  gardenWillow(props,random,.412,.278,.0108);
  gardenWillow(props,random,.412,.302,.0092);
  const clay=paint('#8c5846');
  for(const [x,z] of [[.363,.285],[.370,.286],[.378,.285],[.386,.283]]) {
    const y=groundHeight(x,z);
    props.add('octagon',clay,x,y+.00065,z,.0020,.0013,.0020);
    if(x<.383) props.add('foliage',willow[3],x,y+.0022,z,.0028,.0029,.0025);
  }
}

function plantGroves(props,random) {
  const bins = groveCounts.length, step=1.36/bins;
  const occupied = [...precincts,[[-.301,-.151],[.056,.060]], [hillsTower[0],[.042,.039]], [hillsTower[1],[.014,.015]]]
    .map(area=>Array.isArray(area) ? area : [area.centre,area.extent]);
  const paths=parks.flatMap(walk=>walk.getSpacedPoints(50));
  const shadows=[];
  const inFittedGrove = (x,z) => precinctGroves.areas.some(([a,b,rx,rz])=>((x-a)/rx)**2+((z-b)/rz)**2<1);
  for(let row=0;row<bins;row++) for(let col=0;col<bins;col++) {
    const desired = Math.round(groveCounts[row][col]*.93);
    let planted=0;
    for(let attempt=0;attempt<desired*5 && planted<desired;attempt++) {
      const x=(col+random())*step-.68,z=(row+random())*step-.68;
      if(Math.hypot(x,z)>radius-.006) continue;
      if(inFittedGrove(x,z)) {planted++;continue;}
      if(occupied.some(([[a,b],[rx,rz]])=>((x-a)/rx)**2+((z-b)/rz)**2<1)) continue;
      if(paths.some(p=>(p.x-x)**2+(p.z-z)**2<.0034**2)) continue;
      const d=shoreDistance(x,z);
      if(d<.0024 || random()>.76+.40*noise(x*23,z*23)) continue;
      const size=.0066+random()*.0067;
      groveTree(props,random,x,groundHeight(x,z),z,size,d<.028);
      shadows.push([x,z,size]);
      planted++;
    }
  }
  const localRandom=seeded(14217);
  for(const [x,z,size] of precinctGroves.positions) {
    const d=shoreDistance(x,z);
    if(d<-.0005) continue;
    let y=groundHeight(x,z);
    if(x<-.390&&z<.003) {
      for(const {level,polygons} of lingyinTerraces) {
        if(polygons.some(([boundary,...holes])=>insideOutline(x,z,boundary)&&!holes.some(hole=>insideOutline(x,z,hole)))) {
          y=Math.max(y,level);
        }
      }
    }
    groveTree(props,localRandom,x,y,z,size,d<.028);
    shadows.push([x,z,size]);
  }
  const nanpingRandom=seeded(48107);
  for(const [x,z,base,size,spreading] of nanpingTrees) {
    const y=Math.max(base-.00035,groundHeight(x,z));
    if(spreading) {
      const angle=nanpingRandom()*Math.PI*2;
      const tint=forest[Math.floor(nanpingRandom()*forest.length)];
      props.add('trunk',treeBark,x,y+size*.26,z,size*.092,size*.55,size*.092,angle,.08);
      props.add('woodlandCrownB',tint,x,y+size*.68,z,size*1.14,size*.52,size*.96,angle);
    } else {
      groveTree(props,nanpingRandom,x,y,z,size,false);
    }
    shadows.push([x,z,size]);
  }
  return shadows;
}

function shadeGroves(root,trees) {
  const map=root.getObjectByName('西湖地形').material.map;
  const canvas=map.image, ctx=canvas.getContext('2d');
  const footprint=document.createElement('canvas');
  footprint.width=footprint.height=24;
  const dust=footprint.getContext('2d');
  const gradient=dust.createRadialGradient(12,12,2,12,12,12);
  gradient.addColorStop(0,'rgba(50,66,53,.32)');
  gradient.addColorStop(1,'rgba(50,66,53,0)');
  dust.fillStyle=gradient;
  dust.fillRect(0,0,24,24);
  for(const [x,z,size] of trees) {
    const r=size*canvas.width/1.4;
    ctx.drawImage(footprint,(x/1.4+.5)*canvas.width-r*.58,
      (.5-z/1.4)*canvas.height-r*.82,r*1.92,r*1.79);
  }
  map.needsUpdate=true;
}

function landscapeDetails(root,props,random) {
  for (const walk of parks) {
    ribbon(root,walk===southPark?leifengWalk:walk,.00285,p=> groundHeight(p.x,p.z)+.0017,pathStone);
  }
  scenicPrecincts(root,props);
  shadeGroves(root,plantGroves(props,random));
  addLeifengPagoda(root,props,...hillsTower[0]);
  addBaochuPagoda(root,props,...hillsTower[1]);
}

export function updatePlaqueLabel(board,text) {
  if(board.name===text) return;
  const texture=board.material.map;
  const canvas=texture.image;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#e8dfc4'; ctx.strokeStyle='#766b51'; ctx.lineWidth=5;
  ctx.beginPath();ctx.roundRect(4,4,canvas.width-8,120,18);ctx.fill();ctx.stroke();
  ctx.font='600 104px "PingFang SC", "Songti SC", serif'; ctx.textBaseline='middle';ctx.textAlign='center';
  ctx.fillStyle='#26382d';ctx.fillText(text,canvas.width*.5,66,canvas.width-22);
  board.name=text;
  texture.needsUpdate=true;
}

function label(root,props,[text,[x,y,z],width,anchor,panoramaID]) {
  const canvas=document.createElement('canvas');
  const height=.026;
  canvas.width=Math.round(128*width/height); canvas.height=128;
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace; texture.anisotropy=4;
  const material=new MeshBasicMaterial({map:texture,transparent:true,alphaTest:.4,toneMapped:false});
  const board=new Mesh(new PlaneGeometry(width,height),material);
  const back=new Mesh(board.geometry,new MeshBasicMaterial({color:0xd5ceb8,toneMapped:false}));
  back.rotation.y=Math.PI;
  board.add(back);
  board.userData.originalName=text;
  board.userData.landmark=true;
  board.userData.panoramaID=panoramaID;
  const base=Math.max(y,groundHeight(x,z)+.006);
  board.position.set(x,base,z);
  board.rotation.x=-48*Math.PI/180;
  updatePlaqueLabel(board,text);
  root.add(board);
  beam(props,paint('#8c7753'),[x,base-.006,z+.005],anchor,.00065,.00065);
}

export function generateWestLake(root) {
  // Keep the mainland grove layout stable when lake landmarks are updated.
  const rng=seeded(2629905013);
  const props=new Props();
  addGround(root);
  addDisplayRim(root,terrainEdge());
  const water=makeWater();
  root.add(water.mesh);
  addLakeIslands(root,props);
  addNorthLakeLandmarks(root,props,ribbon);
  addThreePools(root);
  landscapeDetails(root,props,rng);
  addLotusGarden(root,props);
  signs.forEach(sign=>label(root,props,sign));
  props.mount(root);
  return water;
}

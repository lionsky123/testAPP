import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute,
  Mesh, MeshStandardMaterial, SRGBColorSpace,
} from './vendor/three-r187.js';
import earcut from './vendor/earcut-3.2.4.js';
import { beam, innerLake, lakeLevel, makeIsland, seeded } from './landscape.js';
import { islandGardenWalks, islandOutlines, islandPlants } from './shore-layout.js';

const granite=new Color('#a4a194'), lightStone=new Color('#c2beb1'), stoneEdge=new Color('#8e8b80');
const roof=new Color('#505052'), ridge=new Color('#747471');
const timber=new Color('#785243'), weatheredWood=new Color('#695649'), darkWood=new Color('#54463d');
const floorboards=new Color('#706056'), screen=new Color('#98786b');
const straw=new Color('#9d885c'), strawDark=new Color('#8c7857');
const bark=new Color('#756956');
const willowColors=['#698344','#6d8743','#7d914e','#62783e','#859454'].map(value=>new Color(value));
const bankColors=['#667350','#7d875a','#6f7f54','#89936b','#576c54'].map(value=>new Color(value));

// Positions measured along the planted banks and inside the courtyards.
const willowGroups=[
  [-.00566,.05776,.00700],[.00503,.05258,.01000],[.00632,.06424,.00800],[.03646,.03897,.01100],
  [.03548,.05064,.00800],[.02998,.05874,.00700],[.05168,.04254,.01000],[.07242,.04675,.01100],
  [.07274,.05582,.01000],[.08376,.0448,.00900],[.09089,.05128,.00700],[.1126,.06586,.01000],
  [.10871,.07234,.00700],[.12005,.08952,.00800],[.11033,.09535,.01100],[.11584,.10636,.01000],
  [.09802,.11382,.00800],[.10028,.12451,.01000],[.09607,.13358,.01000],[.08246,.14233,.01100],
  [.06983,.14913,.01100],[.05654,.15367,.00800],[.04326,.14233,.01000],[.01993,.13552,.00900],
  [.01572,.1096,.00500],[.00179,.0853,.00700],[-.00728,.07137,.00800],[-.00016,.06684,.00800],
  [-.0115,.09081,.00600],[.04261,.05614,.00900],
];
const heartGroves=[
  [.01396,-.08785,.00700],[.0137,-.08285,.00700],[.01633,-.07759,.00800],[.02001,-.07706,.00700],
  [.02238,-.0818,.00500],[.01896,-.09021,.00600],[.0379,-.09021,.00500],[.04342,-.09127,.00700],
  [.04894,-.09048,.00700],[.05157,-.08574,.00800],[.05447,-.08101,.00700],[.05,-.0768,.00500],
  [.04579,-.07549,.00600],[.04368,-.10652,.00500],[.04737,-.10389,.00700],[.04526,-.1031,.00600],
  [.01002,-.09574,.00400],
];
const ruanGroves=[
  [-.05284,-.10284,.00600],[-.04758,-.09127,.00600],[-.05336,-.08758,.00500],[-.04284,-.08574,.00700],
  [-.04074,-.08075,.00800],[-.04311,-.07654,.00700],[-.03995,-.07312,.00600],[-.03232,-.0718,.00500],
  [-.02812,-.08811,.00500],[-.02128,-.09074,.00700],[-.01707,-.08785,.00700],[-.01707,-.08075,.00600],
  [-.04311,-.10678,.00800],[-.03916,-.11099,.00800],[-.03232,-.11204,.00800],[-.0289,-.10757,.00600],
  [-.03101,-.09679,.00400],
];

function parts(props,x,z,angle) {
  const sin=Math.sin(angle), cos=Math.cos(angle);
  return (kind,color,u,y,v,w,h,d)=>props.add(kind,color,x+u*cos+v*sin,y,z-u*sin+v*cos,w,h,d,angle);
}

function slabTiles() {
  const canvas=document.createElement('canvas');
  const size=1024, columns=54, rows=48;
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'), random=seeded(1883);
  ctx.fillStyle='#77736a';
  ctx.fillRect(0,0,size,size);
  const w=size/columns, d=size/rows;
  for(let row=0;row<rows;row++) for(let col=-1;col<columns;col++) {
    const x=(col+(row%2)*.5)*w,y=row*d;
    const tone=126+Math.floor(random()*37);
    ctx.fillStyle='rgb('+tone+','+(tone-2)+','+(tone-7)+')';
    ctx.fillRect(x+1,y+1,w-1,d-1);
    ctx.fillStyle='rgba(238,235,219,.23)';
    ctx.fillRect(x+1,y+1,w-2,1);
    for(let i=0;i<12;i++) {
      ctx.fillStyle=random()>.55?'rgba(233,231,222,.12)':'rgba(54,53,47,.10)';
      ctx.fillRect(x+2+random()*(w-4),y+2+random()*(d-4),1+random()*2,1+random()*2);
    }
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function gardenPaving(root) {
  const positions=[], indices=[], uv=[];
  const topAt=(x,z)=>{
    if(Math.abs(x-.0544)<.0041&&Math.abs(z-.0945)>.011&&(z<.0605||z>.128)) {
      return .0249+.00032*(Math.floor(z/.002)%3);
    }
    return .0255;
  };
  const vertex=(x,y,z)=>{
    positions.push(x,y,z);
    uv.push((x+.005)/.124,(z-.036)/.118);
  };
  for(const polygon of islandGardenWalks) {
    const starts=[], points=[], start=positions.length/3;
    for(const outline of polygon) {
      if(points.length) starts.push(points.length);
      points.push(...outline);
    }
    const triangles=earcut(points.flat(),starts);
    for(const [x,z] of points) vertex(x,topAt(x,z),z);
    for(let i=0;i<triangles.length;i+=3) indices.push(start+triangles[i],start+triangles[i+2],start+triangles[i+1]);
    for(const outline of polygon) for(let i=0;i<outline.length;i++) {
      const [x,z]=outline[i], [a,b]=outline[(i+1)%outline.length];
      const y=topAt(x,z), next=topAt(a,b), n=positions.length/3;
      vertex(x,y,z);
      vertex(a,next,b);
      vertex(a,next-.0018,b);
      vertex(x,y-.0018,z);
      indices.push(n,n+1,n+2,n,n+2,n+3);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,new MeshStandardMaterial({map:slabTiles(),roughness:.97,side:DoubleSide}));
  mesh.name='小瀛洲环池石径与十字石桥';
  root.add(mesh);
}

function octagon(x,z,r,i) {
  const theta=(i+.5)*Math.PI/4;
  return [x+r*Math.sin(theta),z+r*Math.cos(theta)];
}

function octagonalRail(props,x,z,y,r,height,entrance) {
  for(let i=0;i<8;i++) {
    const [ax,az]=octagon(x,z,r,i), [bx,bz]=octagon(x,z,r,i+1);
    props.add('box',granite,ax,y+height*.5,az,.00050,height,.00050,Math.PI*i/4);
    props.add('column',lightStone,ax,y+height+.00012,az,.00058,.00028,.00058);
    if(i===entrance) continue;
    for(const h of [.22,.89]) beam(props,granite,[ax,y+height*h,az],[bx,y+height*h,bz],.00026,.00022);
    for(let j=0;j<4;j++) {
      const u=(j+.5)/4,v=.108;
      const point=(f,h)=>[ax+(bx-ax)*f,y+height*h,az+(bz-az)*f];
      beam(props,granite,point(u-v,.27),point(u+v,.83),.00018,.00015);
      beam(props,granite,point(u-v,.83),point(u+v,.27),.00018,.00015);
    }
  }
}

function openGardenPavilion(props) {
  const x=.05434,z=.09443,y=.02555;
  const place=parts(props,x,z,0);
  place('octagon',stoneEdge,0,y-.00047,0,.0138,.0011,.0138);
  place('octagon',granite,0,y+.00020,0,.0132,.00049,.0132);
  for(const u of [-1,1]) for(const v of [-1,1]) {
    place('octagon',granite,u*.00384,y+.00036,v*.00384,.00116,.00074,.00116);
    place('column',weatheredWood,u*.00384,y+.00317,v*.00384,.00062,.00632,.00062);
  }
  for(const v of [-1,1]) place('box',darkWood,0,y+.0058,v*.00372,.00843,.00060,.00066);
  place('squareTiles',roof,0,y+.00598,0,.0128,.00595,.01254);
  place('box',ridge,0,y+.01204,0,.0020,.00057,.00126);
}

function gardenHall(props,[x,z,w,d,a,floor,target]) {
  const place=parts(props,x,z,a), rise=.0040, top=target-rise;
  place('box',stoneEdge,0,floor-.00048,0,w*1.04,.00124,d*1.04);
  place('box',granite,0,floor+.00012,0,w*.92,.00077,d*.90);
  const lip=d*.335,height=top-floor;
  for(const side of [-1,1]) {
    for(let i=-2;i<=2;i++) {
      const u=i*w*.182;
      place('column',weatheredWood,u,floor+height*.5,side*lip,.00070,height,.00070);
      place('box',granite,u,floor+.00030,side*lip,.00100,.00054,.00086);
    }
    place('box',darkWood,0,top-.00045,side*lip,w*.82,.00078,.00075);
    for(let j=0;j<4;j++) {
      const u=(j-1.50)*w*.18;
      place('box',weatheredWood,u,floor+.00092,side*lip,w*.147,.00112,.00033);
      for(let i=0;i<3;i++) place('box',screen,u+(i-1)*w*.039,floor+.00158,side*lip,.00018,.00106,.00022);
      place('box',darkWood,u,floor+.00225,side*lip,w*.159,.00030,.00029);
    }
  }
  place('hallTiles',roof,0,top,0,w,rise,d);
  place('box',ridge,0,target,0,w*.55,.00043,.00061);
}

function lakeTrees(props,list,surface,random,weeping) {
  const palette=weeping?willowColors:bankColors;
  for(const [x,z,size] of list) {
    const y=surface(x,z), azimuth=random()*Math.PI*2;
    const pick=Math.floor(random()*palette.length), tint=palette[pick],h=size*(weeping?.88:.76)+size*random()*.22;
    props.add('trunk',bark,x,y+h*.34,z,h*.098,h*.70,h*.098,azimuth,(random()-.5)*.21);
    if(weeping) {
      const width=h*(1.38+.34*random());
      props.add('groveCrown',tint,x,y+h*.81,z,width*.66,h*.37,width*.71,azimuth);
      for(let i=0;i<3;i++) {
        const a=azimuth+i*2.10,dx=Math.cos(a)*width*.20,dz=Math.sin(a)*width*.20;
        props.add('droopingSprays',tint,x+dx,y+h*(.70+.17*random()),z+dz,width*.76,h*.82,width*.74,a);
      }
    } else {
      const width=h*(1.31+.43*random());
      props.add('groveCrown',tint,x,y+h*.72,z,width*.74,h*.60,width*.71,azimuth);
      props.add('islandLeaves',tint,x,y+h*.89,z,width,h*.62,width*.93,azimuth);
      props.add('islandLeaves',palette[(pick+1)%palette.length],x,y+h*.77,z,width*1.11,h*.50,width,azimuth+1.3);
    }
  }
}

function plantedAt(measured, groups) {
  return [...measured,...groups.filter(([x,z])=>measured.every(([a,b])=>Math.hypot(x-a,z-b)>.00245))];
}

function retainingBank(props,outline,random,scale) {
  const grays=['#85877c','#8b8d81','#777b70','#9a9a8e'].map(value=>new Color(value));
  for(let i=0;i<outline.length;i++) {
    const [x,z]=outline[i],[ex,ez]=outline[(i+1)%outline.length];
    const dx=ex-x,dz=ez-z, length=Math.hypot(dx,dz), count=Math.max(1,Math.round(length/.00175));
    for(let j=0;j<count;j++) {
      const t=(j+.5)/count, y=lakeLevel+scale*(.00015+.00050*random());
      const color=grays[Math.floor(random()*grays.length)];
      props.add('shrub',color,x+dx*t,y,z+dz*t,length/count*1.35,scale*.00120,scale*(.00137+random()*.00062),
        -Math.atan2(dz,dx)+(random()-.5)*.30,(random()-.5)*.26);
    }
  }
}

function lakeHeartPavilion(props) {
  const x=.02872,z=-.09870,base=.02096,floor=.0233;
  const place=parts(props,x,z,0);
  place('box',granite,0,base-.00048,0,.01775,.00142,.01762);
  place('octagon',stoneEdge,0,.02191,0,.0184,.0019,.0184);
  place('octagon',lightStone,0,.02264,0,.01860,.00058,.01860);
  place('octagon',floorboards,0,floor-.00024,0,.01658,.00065,.01658);
  for(let i=0;i<6;i++) {
    const y=floor-(i+1)*.00040;
    place('box',i%2?granite:lightStone,0,y-.00030,.00755+.00059*i,.00607,.00060,.00073);
  }
  octagonalRail(props,x,z,.02290,.00842,.00246,0);
  const eave=.03176;
  for(let i=0;i<8;i++) {
    const [ax,az]=octagon(x,z,.00661,i), [bx,bz]=octagon(x,z,.00661,i+1);
    props.add('column',timber,ax,(floor+eave)*.5,az,.00076,eave-floor,.00076);
    props.add('octagon',lightStone,ax,floor+.00022,az,.00118,.00061,.00118);
    props.add('box',darkWood,ax,eave-.00074,az,.00127,.00084,.00127,i*Math.PI*.25);
    beam(props,darkWood,[ax,eave-.00023,az],[bx,eave-.00023,bz],.00055,.00065);
  }
  place('octagonalTiles',roof,0,eave,0,.0194,.00344,.0193);
  place('octagon',darkWood,0,.03466,0,.01164,.0024,.01164);
  for(let i=0;i<8;i++) {
    const [ax,az]=octagon(x,z,.00567,i), [bx,bz]=octagon(x,z,.00567,i+1);
    props.add('column',timber,ax,.0362,az,.00059,.00403,.00059);
    for(let k=1;k<=6;k++) {
      const u=k/7;
      props.add('box',screen,ax+(bx-ax)*u,.03636,az+(bz-az)*u,.00022,.00295,.00023,Math.PI*i*.25);
    }
    for(const y of [.03533,.03736]) beam(props,darkWood,[ax,y,az],[bx,y,bz],.00042,.00032);
  }
  place('octagonalTiles',roof,0,.03764,0,.01785,.00552,.01776);
  place('octagon',ridge,0,.04327,0,.00133,.00051,.00133);
  place('spire',roof,0,.04394,0,.00077,.00095,.00077);
}

function heartCorridor(props,x,z,w,d,angle,floor) {
  const place=parts(props,x,z,angle),eave=floor+.00271;
  place('box',granite,0,floor-.00019,0,w,.00083,d*.94);
  for(const side of [-1,1]) {
    for(let i=0;i<7;i++) place('column',weatheredWood,w*(i/6-.5)*.89,floor+.00134,side*d*.32,.00041,.00269,.00041);
    place('box',stoneEdge,0,floor+.00034,side*d*.41,w*.94,.00048,.00029);
  }
  place('hallTiles',roof,0,eave,0,w*1.015,.00176,d);
}

function lakesideGate(props) {
  const place=parts(props,.03421,-.07938,-.045), y=.01949;
  place('box',granite,0,y-.00029,0,.01132,.00074,.00734);
  place('box',lightStone,.00050,y-.00024,.00408,.00470,.00063,.00190);
  for(const x of [-.00416,0,.00416]) for(const z of [-.00147,.00147]) {
    place('column',timber,x,y+.00183,z,.00049,.00364,.00049);
    place('box',stoneEdge,x,y+.00023,z,.00084,.00046,.00084);
  }
  for(const x of [-.00209,.00209]) {
    place('box',weatheredWood,x,y+.00085,.00147,.00373,.00031,.00025);
    place('squareTiles',roof,x,y+.00356,0,.00531,.00287,.00574);
  }
}

function stoneSteps(props,x,z,ex,ez,top,bottom,width) {
  const angle=Math.atan2(ex-x,ez-z), length=Math.hypot(ex-x,ez-z);
  const place=parts(props,x,z,angle), count=10;
  for(let i=0;i<=count;i++) {
    const t=i/count,y=top+(bottom-top)*t;
    place('box',i%3===0?lightStone:granite,0,(y+lakeLevel)*.5-.0008,t*length,
      width,y-lakeLevel+.0016,length/count+.00019);
  }
}

function thatchedHall(props,x,z,w,d,angle,eave,rise) {
  const place=parts(props,x,z,angle),base=.01950;
  place('box',granite,0,base-.00038,0,w*.88,.00079,d*.84);
  place('box',strawDark,0,base+(eave-base)*.49,0,w*.72,eave-base,d*.45);
  const bays=w>.012?5:4, post=(w*.78)/bays;
  for(const side of [-1,1]) {
    for(let i=0;i<=bays;i++) {
      const u=(i-bays*.5)*post;
      place('column',weatheredWood,u,(eave+base)*.5,side*d*.312,.00046,eave-base,.00047);
    }
    for(let i=0;i<bays;i++) {
      const u=(i+.5-bays*.5)*post;
      place('box',straw,u,base+.00075,side*d*.310,post*.84,.00125,.00024);
    }
  }
  place('reedGable',straw,0,eave,0,w,rise,d);
  place('box',strawDark,0,eave+rise-.00005,0,w*.96,.00038,.00060);
  for(const side of [-1,1]) place('box',strawDark,0,eave+.00037,side*.40*d,w*.93,.00037,.00038);
}

function thatchedPavilion(props) {
  const x=-.02259,z=-.10523,y=.01956,r=.00297;
  const place=parts(props,x,z,0);
  place('octagon',granite,0,y-.00022,0,.0069,.00067,.0069);
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    place('column',weatheredWood,r*Math.sin(a),y+.00146,r*Math.cos(a),.00042,.00293,.00042);
  }
  place('reedCone',straw,0,y+.00274,0,.00840,.00335,.0084);
  place('octagon',strawDark,0,y+.00612,0,.00079,.00043,.00079);
}

function timberLanding(props) {
  const boards=[new Color('#81634c'),new Color('#896a50'),new Color('#8a6c53')];
  const x=-.02124,z=-.08039,ex=-.01152,ez=-.07003,length=Math.hypot(ex-x,ez-z);
  const place=parts(props,x,z,Math.atan2(ex-x,ez-z)), count=23;
  for(let i=0;i<count;i++) {
    const t=i/(count-1),y=.01942-.00267*t,width=i>=20?.00427:.00327;
    place('box',boards[i%3],0,y,t*length,width,.00052,length/count*.98);
    if(i%5===0||i===count-1) for(const side of [-1,1]) {
      place('box',weatheredWood,side*width*.45,y-.00037,t*length,.00047,.00325,.00047);
    }
  }
}

export function addLakeIslands(root,props) {
  const garden=makeIsland(islandOutlines.xiaoyingzhou,.01005,innerLake.polygons.map(([outer])=>outer),{shoreWidth:.011});
  garden.mesh.name='小瀛洲岛体';
  root.add(garden.mesh);
  gardenPaving(root);
  openGardenPavilion(props);
  gardenHall(props,[.01164,.12217,.01917,.01685,-.83514,.02544,.03650]);
  gardenHall(props,[.05266,.13748,.01904,.01074,-.01849,.02608,.03574]);
  lakeTrees(props,plantedAt(islandPlants.gardenWillows,willowGroups),garden.heightAt,seeded(1530),true);
  retainingBank(props,islandOutlines.xiaoyingzhou,seeded(4954),1);

  const heart=makeIsland(islandOutlines.huxinting,.0056,[],{
    rocky:true,shoreWidth:.0053,
    bankHeight:(x,z,y)=>y-.0020*Math.exp(-(((x-.0345)/.0085)**2+((z+.0777)/.0074)**2)),
  });
  heart.mesh.name='湖心亭岛体';
  root.add(heart.mesh);
  lakeHeartPavilion(props);
  heartCorridor(props,.01511,-.09558,.01296,.00438,1.48,.02007);
  heartCorridor(props,.03221,-.11078,.01348,.00430,.13,.02004);
  lakesideGate(props);
  stoneSteps(props,.03493,-.07576,.03549,-.06672,.01937,.01613,.00440);
  stoneSteps(props,.04997,-.10289,.05412,-.09589,.01957,.01672,.00370);
  lakeTrees(props,plantedAt(islandPlants.heartTrees,heartGroves),heart.heightAt,seeded(38415),false);
  retainingBank(props,islandOutlines.huxinting,seeded(11203),1.42);

  const ruan=makeIsland(islandOutlines.ruangongdun,.00420,[],{rocky:true,shoreWidth:.0047});
  ruan.mesh.name='阮公墩岛体';
  root.add(ruan.mesh);
  thatchedHall(props,-.04399,-.10162,.01451,.01112,.12848,.02218,.00369);
  thatchedHall(props,-.04819,-.09241,.01014,.00835,1.34836,.02072,.00360);
  thatchedPavilion(props);
  timberLanding(props);
  lakeTrees(props,plantedAt(islandPlants.ruanTrees,ruanGroves),ruan.heightAt,seeded(64013),false);
  retainingBank(props,islandOutlines.ruangongdun,seeded(1941),1.29);
}

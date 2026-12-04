import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial,
} from './vendor/three-r187.js';
import { beam, curve, groundHeight, seeded } from './landscape.js';
import { nanpingTerraces } from './nanping-layout.js';
import { mountTerraces } from './precinct-architecture.js';

const granite=new Color('#a4a094'), trimStone=new Color('#b8b4a5'), foundation=new Color('#918d81');
const plaster=new Color('#b48b4d'), panel=new Color('#764e3b'), timber=new Color('#82503e');
const darkWood=new Color('#624432'), joinery=new Color('#bb935a'), grille=new Color('#bea278');
const roofTile=new Color('#545757'), ridgeStone=new Color('#858176'), slate=new Color('#6d685a');
const trail=new Color('#a9a08a'), bronze=new Color('#847463'), bandBronze=new Color('#b4986f');
const courtyard=new Color('#9d9b91'), retainingWall=new Color('#bfbbaa');

// Roof envelopes measured in the reference. Each row is x, z, roof width and
// depth, heading, courtyard level, stone sill, eave level and ridge level.
const rooms=[
  [-.14259,.456924,.01140,.00925,.175,.02600,.02745,.03013,.03199],
  [-.23839,.49022,.02223,.00745,-1.471,.02600,.02745,.02962,.03106],
  [-.21022,.46155,.01213,.00608,-1.445,.02600,.02745,.02998,.03134],
  [-.20324,.47171,.01498,.00721,.111,.02600,.02745,.03028,.03200],
  [-.17100,.47084,.01212,.00941,.111,.02600,.02745,.03021,.03212],
  [-.15188,.47835,.01273,.00612,-1.408,.02600,.02745,.02962,.03104],
  [-.22395,.50496,.01737,.01437,.126,.02970,.03115,.03520,.03803],
  [-.13295,.49084,.02147,.01059,.142,.02970,.03115,.03431,.03617],
  [-.15881,.49333,.02358,.01084,-1.408,.02600,.03115,.03446,.03632],
  [-.14761,.51144,.02912,.01040,.098,.02970,.03115,.03431,.03620],
  [-.20179,.51964,.01312,.01067,-1.463,.02970,.03115,.03423,.03605],
  [-.20039,.53372,.01232,.01196,-1.441,.02970,.03385,.03720,.03925],
  [-.14659,.52670,.02562,.00859,.081,.02970,.03385,.03688,.03868],
  [-.15354,.54113,.02051,.01352,.122,.03240,.03385,.03770,.04070],
  [-.17182,.55326,.01642,.01329,.152,.03240,.03385,.03983,.04396],
];

function local(props,x,z,angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return (kind,color,u,y,v,w,h,d)=>props.add(kind,color,x+u*c+v*s,y,z-u*s+v*c,w,h,d,angle);
}

function stepsAt(props,x,z,width,run,angle,low,high,count=7) {
  const part=local(props,x,z,angle),depth=run/count;
  for(let i=0;i<count;i++) {
    const y=low+(high-low)*(i+1)/count;
    part('box',i%4===0?trimStone:granite,0,(low+y)*.5,-(i+.5)*depth,width,y-low,depth+.00013);
  }
  for(const side of [-1,1]) {
    const dx=Math.cos(angle)*side*width*.49,dz=-Math.sin(angle)*side*width*.49;
    beam(props,foundation,[x+dx,low+.00072,z+dz],
      [x+dx-Math.sin(angle)*run,high+.00055,z+dz-Math.cos(angle)*run],.00069,.00055);
  }
}

function buildingFoot(part,w,d,court,floor) {
  const width=w*.93, depth=d*.97, low=Math.min(court-.0006,floor-.0009);
  part('box',foundation,0,(low+floor)*.5-.00020,0,width,floor-low,depth);
  part('box',trimStone,0,floor-.00021,0,width*1.022,.00059,depth*1.026);
  part('box',granite,0,floor+.00002,0,width*.92,.00027,depth*.98);
}

function facade(part,w,d,floor,eave,bays,grand) {
  const h=eave-floor,daylight=grand?.25:.19,spacing=w*.81/bays;
  const post=Math.max(.00031,w*.022);
  part('box',plaster,0,floor+h*.46,0,w*.83,h*.92,d*.72);
  for(const side of [-1,1]) {
    for(let j=0;j<=bays;j++) {
      const u=(j-bays*.5)*spacing;
      part('column',timber,u,floor+h*.49,side*d*.388,post,h*.98,post);
      part('octagon',trimStone,u,floor+.00023,side*d*.388,post*1.44,.00049,post*1.44);
      part('box',darkWood,u,eave-h*.085,side*d*.390,post*1.9,h*.12,post*1.14);
    }
    for(let j=0;j<bays;j++) {
      const u=(j+.5-bays*.5)*spacing;
      const opening=spacing*(grand?.80:.72);
      part('box',darkWood,u,floor+h*.455,side*d*.366,opening,h*.73,.00028);
      part('box',panel,u,floor+h*.235,side*d*.373,opening*.90,h*.335,.00029);
      part('box',joinery,u,floor+h*.611,side*d*.376,opening*.88,h*daylight,.00032);
      const bars=grand?6:4;
      for(let k=1;k<bars;k++) {
        part('box',darkWood,u+(k/bars-.5)*opening*.86,floor+h*.611,side*d*.386,.000125,h*daylight,.00012);
      }
      part('box',grille,u,floor+h*.738,side*d*.387,opening*.90,.00015,.00022);
    }
    part('box',darkWood,0,eave-.00041,side*d*.397,w*.88,.00061,.00066);
  }
}

function pitchedRoof(part,kind,w,d,eave,rise,ridgeWidth) {
  part(kind,roofTile,0,eave,0,w,rise,d);
  part('box',ridgeStone,0,eave+rise+.00004,0,w*ridgeWidth,.00028,Math.min(d*.081,.0008));
}

function sideHall(props,[x,z,w,d,angle,court,floor,eave,top]) {
  const part=local(props,x,z,angle);
  buildingFoot(part,w,d,court,floor);
  facade(part,w,d,floor,eave,w>.019?5:w>.013?4:3,false);
  pitchedRoof(part,w/d>1.49?'hallTiles':'templeTiles',w,d,eave,top-eave,w/d>1.49?.76:.36);
}

function gateHall(props) {
  const x=-.185254,z=.472441,w=.0203,d=.01613,angle=.11132;
  const place=local(props,x,z,angle),floor=.02772,eave=.03602;
  buildingFoot(place,w,d,.026,floor);
  const wall=eave-floor;
  place('box',plaster,0,floor+wall*.46,0,w*.65,wall*.92,d*.58);
  for(const side of [-1,1]) {
    for(let i=-2;i<=2;i++) {
      const u=i*w*.162;
      place('column',timber,u,floor+wall*.50,side*d*.326,.00056,wall,.00056);
      place('octagon',trimStone,u,floor+.00031,side*d*.326,.00098,.00062,.00098);
    }
    place('box',darkWood,0,eave-.00030,side*d*.332,w*.80,.00063,.00066);
  }
  pitchedRoof(place,'templeTiles',w,d,eave,.00618,.33);
  stepsAt(props,x+.0009,z-.0101,.0101,.00310,Math.PI+angle,.02602,floor,5);
}

function mainHall(props,[x,z,w,d,angle,court,floor,eave,mid,upper,top]) {
  const place=local(props,x,z,angle);
  buildingFoot(place,w,d,court,floor);
  facade(place,w*.89,d*.88,floor,eave,5,true);
  pitchedRoof(place,'templeTiles',w,d,eave,mid-eave,.36);
  const upperWidth=w*.68,upperDepth=d*.66;
  place('box',darkWood,0,mid-.00023,0,upperWidth*.86,.00065,upperDepth*.78);
  facade(place,upperWidth*.76,upperDepth*.81,mid-.00115,upper,5,true);
  pitchedRoof(place,'templeTiles',upperWidth,upperDepth,upper,top-upper,.35);
  const side=Math.sign(Math.cos(angle));
  stepsAt(props,x-side*Math.sin(angle)*d*.50,z-side*Math.cos(angle)*d*.50,
    w*.59,.00262,angle+Math.PI,court-.00012,floor,5);
}

function tower(props,x,z) {
  const place=local(props,x,z,.12436),floor=.02768;
  buildingFoot(place,.01592,.01527,.026,floor);
  const post=.00082,corner=.00483;
  for(const u of [-corner,corner]) for(const v of [-corner,corner]) {
    place('octagon',trimStone,u,floor+.00027,v,.00125,.00058,.00125);
    place('column',timber,u,(floor+.05138)*.5,v,post,.05138-floor,post);
    place('box',darkWood,u,.04548,v,.00149,.00111,.00142);
    place('box',timber,u,.05018,v,.00112,.00115,.00113);
  }
  for(const v of [-corner,corner]) {
    place('box',darkWood,0,.04499,v,.0111,.00082,.00082);
    place('box',timber,0,.05040,v,.01035,.00105,.00068);
  }
  for(const u of [-corner,corner]) {
    place('box',darkWood,u,.04531,0,.00081,.00106,.0105);
    place('box',timber,u,.05091,0,.00084,.00086,.0104);
  }
  place('box',darkWood,0,.04726,0,.0108,.00061,.00121);
  place('column',bandBronze,0,.04536,0,.00060,.00403,.00061);
  pitchedRoof(place,'squareTiles',.01475,.01442,.04627,.00358,.15);
  pitchedRoof(place,'squareTiles',.01243,.01210,.05178,.00522,.13);
  place('octagon',ridgeStone,0,.05711,0,.00090,.00043,.00090);
}

function suspendedBell(root,x,z) {
  const profile=[
    [.03220,.00269,0],[.03220,.00328,1],[.03249,.00327,1],[.03268,.00318,0],
    [.03328,.00311,0],[.03348,.00317,1],[.03374,.00313,1],[.03412,.00304,0],
    [.03698,.00291,0],[.03728,.00298,1],[.03769,.00296,1],[.03786,.00288,0],
    [.04013,.00267,0],[.04041,.00273,1],[.04065,.00268,1],[.04142,.00252,0],
    [.04177,.00244,1],[.04219,.00240,1],[.04312,.00204,0],[.04370,.00142,0],
    [.04404,.00103,1],[.04420,.00052,0],
  ];
  const positions=[],colors=[],indices=[],segments=54;
  for(const [j,[y,r,band]] of profile.entries()) for(let i=0;i<segments;i++) {
    const angle=i*2*Math.PI/segments;
    const engraving=j>=8&&j<=17&&i%9<=1?.83:1;
    const tone=engraving*(.88+.11*Math.cos(angle+.75)+.045*Math.sin(i*9.13));
    const c=band?bandBronze:bronze;
    positions.push(x+r*Math.cos(angle),y,z+r*.951*Math.sin(angle));
    colors.push(c.r*tone,c.g*tone,c.b*tone);
    if(j) {
      const a=(j-1)*segments+i,b=(j-1)*segments+(i+1)%segments;
      indices.push(a,a+segments,b,a+segments,b+segments,b);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,side:DoubleSide,metalness:.16,roughness:.48}));
  mesh.name='南屏晚钟悬钟';
  root.add(mesh);
}

function censer(props,x,z,y) {
  const part=local(props,x,z,.119);
  for(const u of [-.00092,.00092]) for(const v of [-.00034,.00034]) {
    part('column',bronze,u,y+.00043,v,.00033,.00086,.00034);
  }
  part('octagon',bronze,0,y+.00144,0,.00307,.00160,.00164);
  part('box',bandBronze,0,y+.00204,0,.00315,.00028,.00166);
  for(const u of [-.00149,.00149]) part('box',bronze,u,y+.00237,0,.00029,.00100,.00108);
  part('box',slate,0,y+.00221,0,.00241,.00019,.00120);
}

function courtDetails(props) {
  const runs=[
    [-.18059,.49106,.01152,.00575,.119,.026,.0297],
    [-.17414,.53100,.0122,.00524,.119,.0297,.0324],
    [-.17030,.56717,.01152,.00574,.118,.0324,.0351],
  ];
  for(const [x,z,width,run,angle,low,high] of runs) stepsAt(props,x,z,width,run,Math.PI+angle,low,high,9);
  censer(props,-.179123,.504075,.02971);
  censer(props,-.173326,.542037,.03242);
  censer(props,-.171149,.577286,.03512);
  const steles=seeded(4719);
  for(const [x,z,y,angle] of [[-.212,.5022,.0297,.119],[-.182,.4890,.026,.119],[-.1467,.4927,.0297,.119]]) {
    const part=local(props,x,z,angle);
    part('box',granite,0,y+.00031,0,.00287,.00062,.00123);
    part('box',trimStone,0,y+.00081,0,.00258,.00043,.00100);
    if(steles()>.40) part('box',slate,0,y+.00147,0,.00198,.00102,.00039);
  }
}

export function addNanping(root,props,ribbon) {
  mountTerraces(root,nanpingTerraces,[-.249,.443,.137,.169],'南屏晚钟四级石庭',
    {surface:courtyard,skirt:retainingWall,fineTiles:true});
  rooms.forEach(room=>sideHall(props,room));
  gateHall(props);
  mainHall(props,[-.176915,.519961,.03018,.02303,.11973,.0297,.03133,.04329,.04862,.05011,.05643]);
  mainHall(props,[-.169198,.591872,.02766,.02182,-1.47369,.0351,.03673,.04433,.04792,.04881,.05249]);
  tower(props,-.206161,.484314);
  suspendedBell(root,-.206161,.484314);
  courtDetails(props);
  const west=curve([[-.274,.4808],[-.2650,.4813],[-.2570,.4789],[-.2463,.4768]]);
  const east=curve([[-.118,.4812],[-.108,.4834],[-.0994,.4872],[-.0912,.4907]]);
  for(const path of [west,east]) {
    ribbon(root,path,.00189,p=>groundHeight(p.x,p.z)+.00042,trail,undefined,35).name='南屏晚钟山门外步道';
  }
}

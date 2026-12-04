import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from './vendor/three-r187.js';
import { beam, curve, groundHeight, lakeLevel, mainLake, makeIsland, noise, sampleSurvey, seeded, smooth } from './landscape.js';
import { islandOutlines } from './shore-layout.js';
import { baiTrees, gushanHill, suTrees } from './dike-layout.js';
import { brokenBridgeEnds, makeBrokenBridge, makeStoneArch } from './broken-bridge.js';
import { gushanCanopies, shadeGushanHill } from './gushan-forest.js';

const grayStone=new Color('#a5a198'), capStone=new Color('#b3b0a3');
const bankFoot=new Color('#a49f8f'), earth=new Color('#8b8b72');
const turf=new Color('#79875c'), paving=new Color('#a19e91'), joint=new Color('#878579');
const verge=new Color('#667d70'), gardenTrail=new Color('#a39d85');
const trunk=new Color('#6e6253'), trim=new Color('#896551'), wood=new Color('#6b5042');
const darkWood=new Color('#5e493a'), roof=new Color('#45494a'), ridge=new Color('#858177');
const leafColors=['#617151','#708156','#76885b','#5e764f','#819066'].map(value=>new Color(value));

const suBridges=[
  ['跨虹桥',-.19523,-.18979,.01363,.186,.983,.00707],
  ['东浦桥',-.18385,-.13163,.01435,.198,.980,.00710],
  ['压堤桥',-.15855,-.01729,.01345,.199,.980,.00708],
  ['望山桥',-.13317,.11597,.01482,.202,.979,.00718],
  ['锁澜桥',-.10608,.23650,.01450,.265,.964,.00718],
  ['映波桥',-.06655,.34293,.01403,.320,.947,.00720],
];

function arch(root,props,[name,x,z,length,dx,dz,width],entry=.01916) {
  const start=[x-dx*length*.5,z-dz*length*.5],end=[x+dx*length*.5,z+dz*length*.5];
  root.add(makeStoneArch([start,end],props,{
    name,width,deck:t=>entry+.00258*Math.sin(Math.PI*t)**1.42,
    span:length*.246,rise:.00372,spring:.01570,sections:length>.011?6:5,railHeight:.00168,
  }));
  return [start,end];
}

const dikeStone=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.96});

function groundStrip(root,name,track,width,level,taperStart=1,taperEnd=1) {
  const xz=[],colors=[],indices=[];
  const steps=Math.max(6,Math.ceil(track.getLength()/.0025)), tint=new Color();
  const profile=[
    [-.503,.01505,bankFoot],[-.505,.01631,capStone],[-.47,.01642,earth],
    [-.335,0,turf],[-.249,-.00005,verge],[-.190,-.00005,verge],[-.173,.00017,joint],[-.147,.00027,paving],
    [.147,.00027,paving],[.173,.00017,joint],[.190,-.00005,verge],[.249,-.00005,verge],
    [.335,0,turf],[.47,.01642,earth],[.505,.01631,capStone],[.503,.01505,bankFoot],
  ];
  for(let i=0;i<=steps;i++) {
    const t=i/steps,p=track.getPointAt(t),d=track.getTangentAt(t),grade=level(p,t);
    const taper=1-(1-taperStart)*(1-smooth(0,.12,t))-(1-taperEnd)*smooth(.88,1,t);
    for(let j=0;j<profile.length;j++) {
      const [u,y,color]=profile[j],offset=width*taper*u;
      xz.push(p.x-d.z*offset,y<.001?grade+y:y,p.z+d.x*offset);
      tint.copy(color).multiplyScalar(.91+.17*noise(p.x*415+j*.41,p.z*416));
      colors.push(tint.r,tint.g,tint.b);
      if(i&&j) {
        const k=i*profile.length+j,a=k-profile.length;
        indices.push(a-1,k-1,a,a,k-1,k);
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(xz,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,dikeStone);
  mesh.name=name;
  root.add(mesh);
}

function seams(props,track,width,level) {
  const count=Math.floor(track.getLength()/.0094);
  for(let i=1;i<count;i++) {
    const t=i/count,p=track.getPointAt(t),d=track.getTangentAt(t),y=level(p,t)+.00030;
    const half=width*.138;
    beam(props,joint,[p.x-d.z*half,y,p.z+d.x*half],[p.x+d.z*half,y,p.z-d.x*half],.00010,.00008);
  }
}

function dikeTrees(props,points,random) {
  for(const [x,z,bottom,size] of points) {
    const angle=random()*Math.PI*2,tint=leafColors[Math.floor(random()*leafColors.length)];
    const w=size*1.08,height=size*(.91+.12*random());
    props.add('trunk',trunk,x,bottom+height*.34,z,size*.097,height*.71,size*.099,angle,(random()-.5)*.24);
    props.add('groveCrown',tint,x,bottom+height*.76,z,w*.70,height*.54,w*.66,angle);
    props.add('droopingSprays',tint,x,bottom+height*.80,z,w,height*.83,w,angle);
    props.add('islandLeaves',tint,x,bottom+height*.87,z,w*.91,height*.43,w*.87,angle+1.7);
  }
}

function suDike(root,props) {
  const bridges=suBridges.map(bridge=>arch(root,props,bridge));
  const grade=()=>.01889;
  const straights=[
    [[-.20379,-.22925],bridges[0][0]],
    [bridges[0][1],[-.19070,-.16477],bridges[1][0]],
    [bridges[1][1],[-.17996,-.114],[-.16815,-.061],bridges[2][0]],
    [bridges[2][1],[-.15508,0],[-.13620,.101],bridges[3][0]],
    [bridges[3][1],[-.12210,.17],bridges[4][0]],
    [bridges[4][1],[-.08262,.301],bridges[5][0]],
    [bridges[5][1],[-.05250,.386],[-.04979,.397]],
  ];
  for(const [i,points] of straights.entries()) {
    const track=curve(points);
    groundStrip(root,'苏堤石砌堤岸',track,.0160,grade,i===0?.72:.49,i===straights.length-1?.74:.49);
    seams(props,track,.0160,grade);
  }
  const roadSouth=curve([[-.04979,.397],[-.0444,.408],[-.036,.4137],[-.0238,.417]]);
  groundStrip(root,'苏堤南端坡道',roadSouth,.0081,(p,t)=>.01889+(Math.max(.0181,groundHeight(p.x,p.z))-.01889)*t);
  dikeTrees(props,suTrees,seeded(69043));
}

function baiDike(root,props) {
  const [from,to]=arch(root,props,['锦带桥',.03232,-.30289,.00970,.835,-.550,.00542]);
  const western=curve([[-.0405,-.2516],[-.0292,-.2611],[-.0160,-.2716],[.001,-.28297],[.020,-.29475],from]);
  const eastern=curve([to,[.043,-.30980],[.067,-.31915],[.082,-.32408],
    [.099,-.33005],[.108,-.33470],brokenBridgeEnds[0]]);
  const eastRamp=curve([brokenBridgeEnds[1],[.1567,-.4017],[.1616,-.4091],[.1652,-.4161]]);
  const flat=()=>.01889, ramp=(_p,t)=>.01889+.00107*smooth(.84,1,t);
  groundStrip(root,'白堤西段石砌堤岸',western,.0127,flat,.78,.48);
  groundStrip(root,'白堤东段石砌堤岸',eastern,.0125,ramp,.49,.75);
  groundStrip(root,'断桥东端坡道',eastRamp,.0101,(p,t)=>.01996+(Math.max(.01801,groundHeight(p.x,p.z))-.01996)*t,.94,.72);
  seams(props,western,.0127,flat);
  seams(props,eastern,.0125,ramp);
  dikeTrees(props,baiTrees,seeded(91721));
  root.add(makeBrokenBridge(props));
}

function local(props,x,z,angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return (kind,color,u,y,v,w,h,d)=>props.add(kind,color,x+u*c+v*s,y,z-u*s+v*c,w,h,d,angle);
}

const halls=[
  [-.1330,-.21825,.01080,.00592,.377,.02098,.02633],
  [-.1266,-.22300,.00975,.00335,1.101,.02185,.02582],
  [-.08800,-.23000,.01361,.00770,.10000,.02262,.02959],
  [-.09830,-.22600,.00957,.00390,1.24000,.02108,.02433],
  [-.04310,-.24960,.01046,.00633,.35000,.02053,.02680],
];

const pavilions=[
  [-.12920,-.23340,.00709,.00679,.30000,.02895,.03420],
  [-.14000,-.22660,.00616,.00524,.32001,.02438,.02860],
  [-.06540,-.27100,.00684,.00593,-.83720,.02494,.03100],
  [-.03730,-.24330,.00518,.00449,-.84720,.02006,.02392],
  [-.07580,-.22830,.00498,.00431,1.14720,.02112,.02561],
];

function gushanHall(props,[x,z,w,d,angle,level,top],pavilion) {
  const part=local(props,x,z,angle);
  const rise=(top-level)*(pavilion?.48:.41),eave=top-rise,h=eave-level;
  part('box',grayStone,0,level-.00022,0,w*1.055,.00112,d*1.11);
  part('box',capStone,0,level+.00032,0,w*.990,.00055,d*1.05);
  if(!pavilion) part('box',darkWood,0,level+h*.48,0,w*.80,h*.83,d*.59);
  const bays=pavilion?2:w>.012?4:3;
  for(const side of [-1,1]) {
    for(let i=0;i<=bays;i++) {
      const u=(i/bays-.5)*w*.80;
      part('column',trim,u,level+h*.5,side*d*.335,.00036,h,.00036);
      part('octagon',grayStone,u,level+.00036,side*d*.335,.00064,.00038,.00064);
    }
    for(let j=0;j<bays;j++) {
      const u=((j+.5)/bays-.5)*w*.8;
      part('box',wood,u,level+h*.24,side*d*.327,w*.66/bays,.00057,.00023);
      if(!pavilion) for(let k=-2;k<=2;k++) {
        part('box',trim,u+k*w*.027,level+h*.60,side*d*.325,.00014,h*.35,.00025);
      }
    }
    part('box',darkWood,0,eave-.00029,side*d*.36,w*.86,.00040,.00045);
  }
  part(pavilion?'squareTiles':'hallTiles',roof,0,eave,0,w,rise,d);
  part('box',ridge,0,top+.00005,0,w*(pavilion?.17:.70),.00030,.00037);
}

function stairway(props,x,z,ex,ez,width,first,last,count) {
  const dx=ex-x,dz=ez-z,total=Math.hypot(dx,dz),part=local(props,x,z,Math.atan2(dx,dz));
  const base=Math.min(first,last)-.0008;
  for(let i=0;i<count;i++) {
    const t=i/(count-1),top=first+(last-first)*t;
    part('box',i%3===0?capStone:grayStone,0,(top+base)*.5,t*total,width,top-base,total/(count-1)+.00011);
  }
}

function gushan(root,props,ribbon) {
  const houseBases=[...halls,...pavilions];
  const slopeAt=(x,z)=>{
    let y=sampleSurvey(gushanHill,x,z);
    for(const [a,b,w,d,angle,level] of houseBases) {
      const c=Math.cos(angle),s=Math.sin(angle),u=(x-a)*c-(z-b)*s,v=(x-a)*s+(z-b)*c;
      const edge=Math.max(Math.abs(u)/(w*.51),Math.abs(v)/(d*.54));
      y-=Math.max(0,y-level+.00055)*(1-smooth(.92,1.19,edge));
    }
    return Math.max(lakeLevel+.00028,y);
  };
  const island=makeIsland(islandOutlines.gushan,.018,[],{bankHeight:slopeAt,maxEdge:.0030});
  island.mesh.name='孤山台地与山丘';
  shadeGushanHill(island.mesh);
  root.add(island.mesh);
  for(const hall of halls) gushanHall(props,hall,false);
  for(const pavilion of pavilions) gushanHall(props,pavilion,true);

  const east=local(props,-.09095,-.22880,.10);
  const west=local(props,-.13110,-.22170,.37);
  west('box',grayStone,0,.02069,0,.01570,.00115,.00985);
  west('box',capStone,-.0011,.02044,.00472,.0115,.00067,.00128);
  east('box',grayStone,0,.02133,0,.02315,.00105,.01281);
  east('box',capStone,0,.02098,.00724,.0234,.00082,.00118);
  const pool=new Color('#6a9a94');
  east('box',grayStone,.0007,.02082,.0092,.0094,.00070,.00593);
  east('box',pool,.0007,.02108,.00923,.0087,.00040,.0051);

  stairway(props,-.1267,-.2317,-.1246,-.2386,.0047,.02205,.02892,12);
  stairway(props,-.1219,-.2199,-.1256,-.2241,.0024,.02071,.0230,6);
  stairway(props,-.1018,-.2233,-.0977,-.2281,.00390,.0203,.02256,7);
  stairway(props,-.0419,-.2465,-.0374,-.2380,.00475,.02049,.01576,11);
  stairway(props,-.1483,-.2381,-.1442,-.2314,.00412,.01939,.02300,8);

  const [from,to]=arch(root,props,['孤山连桥',-.15289,-.24425,.0100,.614,.789,.00488],.01920);
  const approach=curve([[-.20379,-.22925],[-.1975,-.2334],[-.1803,-.2384],[-.1649,-.2457],from]);
  ribbon(root,approach,.0043,(p,t)=>Math.max(.01762,groundHeight(p.x,p.z)+.00058)+.00063*smooth(.76,1,t),
    paving,undefined,54).name='孤山西侧引道';
  const inland=curve([to,[-.1486,-.2349],[-.1490,-.2251],[-.1423,-.2160],[-.1299,-.2127],
    [-.1168,-.2120],[-.1012,-.2149],[-.0932,-.2171],[-.0769,-.2177],[-.0563,-.2244],[-.0430,-.2419],[-.0395,-.2516]]);
  ribbon(root,inland,.00278,p=>island.heightAt(p.x,p.z)+.00108,gardenTrail,undefined,118).name='孤山南岸园径';
  const hillPath=curve([[-.1119,-.2381],[-.0981,-.2470],[-.0863,-.2583],[-.0744,-.2667],[-.0654,-.2707]]);
  ribbon(root,hillPath,.0021,p=>island.heightAt(p.x,p.z)+.00058,paving,undefined,50).name='孤山登高石径';

  const shore=curve(islandOutlines.gushan,true);
  const count=Math.round(shore.getLength()/.0024), random=seeded(31703);
  for(let i=0;i<count;i++) {
    const t=i/count,p=shore.getPointAt(t),d=shore.getTangentAt(t);
    const width=.0015+random()*.00115;
    props.add('shrub',i%3?bankFoot:grayStone,p.x,lakeLevel+.00049,p.z,width,.00115,width*.59,
      -Math.atan2(d.z,d.x)+(random()-.5)*.23);
  }
  gushanCanopies(props,island.heightAt);
}

function innerShoreWalk(root,ribbon) {
  const [[shore]]=mainLake.polygons;
  const shoreline=curve(shore.filter(([x,z])=>x>-.207&&x<.130&&z<-.224).reverse());
  ribbon(root,shoreline,.00133,()=>lakeLevel+.00055,bankFoot,undefined,190).name='里西湖石岸';
  const footpath=curve(shoreline.getSpacedPoints(126).map((p,i)=>{
    const d=shoreline.getTangentAt(i/126),setback=.00425;
    return [p.x+d.z*setback,p.z-d.x*setback];
  }));
  ribbon(root,footpath,.00338,p=>Math.max(lakeLevel+.0018,groundHeight(p.x,p.z)+.00089),
    paving,undefined,190).name='白堤对岸临水步道';
}

export function addNorthLakeLandmarks(root,props,ribbon) {
  suDike(root,props);
  baiDike(root,props);
  gushan(root,props,ribbon);
  innerShoreWalk(root,ribbon);
}

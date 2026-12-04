import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial } from './vendor/three-r187.js';
import { lakeLevel, noise, triangulateFootprint } from './landscape.js';

const scale = .00345;
const limestone = new Color('#9e9d94');
const tint = new Color();
const turn = 2*Math.PI;
const bodyProfile = [[.66,.68],[.82,.85],[1.03,.98],[1.24,1.025],[1.46,1.01],
  [1.68,.95],[1.89,.84],[2.04,.70],[2.12,.64]];
const lanternProfile = [[2.43,.462],[2.51,.455],[2.91,.424],[2.98,.427]];
const stoneSites = [[.044,.179],[.071,.177],[.059,.202]];

function hollowStoneTower() {
  const positions = [], indices = [], colors = [];
  const vertex = (angle,y,r,shade) => {
    const index = positions.length/3;
    const x = Math.sin(angle)*r, z = Math.cos(angle)*r;
    positions.push(x,y,z);
    tint.copy(limestone).multiplyScalar(shade*(.83+.17*noise(x*13+y*9,z*13-y*7)+.12*noise(x*4,y*3+z)));
    colors.push(tint.r,tint.g,tint.b);
    return index;
  };
  const turnedStone = profile => {
    const segments = 60, offset = positions.length/3;
    for (const [row,[y,r,shade,carving=0]] of profile.entries()) for (let i=0;i<segments;i++) {
      const angle = i*turn/segments;
      const lobe = Math.cos(angle*15);
      vertex(angle,y,r+carving*lobe,shade);
      if (row) {
        const a = offset+(row-1)*segments+i, b = offset+(row-1)*segments+(i+1)%segments;
        indices.push(a,b,a+segments,b,b+segments,a+segments);
      }
    }
  };

  const carvedWindows = (profile,centreY,radius,shade) => {
    const sectors = 5, [bottom] = profile[0], [top] = profile.at(-1);
    const rAt = y => {
      let step = 1;
      while (step<profile.length-1 && y>profile[step][0]) step++;
      const [lo,r0] = profile[step-1], [hi,r1] = profile[step];
      return r0+(r1-r0)*(y-lo)/(hi-lo);
    };
    const middleRadius = rAt(centreY), half = middleRadius*Math.PI/sectors;
    const wall = [[-half,bottom],[half,bottom],...profile.slice(1).map(([y])=>[half,y]),
      ...profile.slice(1).reverse().map(([y])=>[-half,y])];
    const circle = r => Array.from({length:14},(_,i) => [
      r*Math.cos(i*turn/14),centreY+r*Math.sin(i*turn/14),
    ]);
    const mouth = circle(radius), rim = circle(radius+.039);
    const masonry = triangulateFootprint([wall,rim],.175);
    const border = triangulateFootprint([rim,mouth],.155);
    const inside = triangulateFootprint([mouth],.170);
    for (let face=0;face<sectors;face++) {
      const angle = face*turn/sectors;
      const at = (u,y,recess,color) => vertex(angle+u/middleRadius,y,rAt(y)-recess,color);
      for (const [grid,recess,color] of [[masonry,0,shade],[border,0,1.05],[inside,.15,.21]]) {
        const start = positions.length/3;
        for (const [u,y] of grid.points) at(u,y,recess,color);
        for (const index of grid.indices) indices.push(start+index);
      }
      for (let i=0;i<mouth.length;i++) {
        const [u,y] = mouth[i], [v,h] = mouth[(i+1)%mouth.length];
        const start = at(u,y,0,.76);
        at(v,h,0,.76);
        at(u,y,.15,.26);
        at(v,h,.15,.26);
        indices.push(start,start+1,start+2,start+1,start+3,start+2);
      }
    }
  };

  turnedStone([
    [0,.99,.69],[.063,1.001,.88],[.125,1.004,.90,.024],[.219,.987,.85,.033],
    [.263,.980,1.01],[.298,.949,.72],[.337,.934,.95],[.396,.898,1.01],[.446,.802,.88],
    [.482,.733,.72],[.519,.746,1.01,.020],[.570,.782,1.03,.067],[.628,.779,.86,.064],
    [.691,.727,.94,.042],[.760,.714,.94],
  ]);
  carvedWindows(bodyProfile,1.345,.209,.95);
  turnedStone([
    [2.028,.709,.88],[2.096,.745,.86],[2.128,.823,.73],[2.178,.969,.93],
    [2.229,1.119,.82],[2.268,1.127,1.07],[2.306,1.083,1.08],[2.355,.915,.96],
    [2.411,.708,.98],[2.452,.495,.90],
  ]);
  carvedWindows(lanternProfile,2.705,.108,.94);
  turnedStone([
    [2.904,.452,.82],[2.958,.503,.89],[2.997,.586,.98],[3.035,.587,1.06],
    [3.086,.459,.98],[3.098,.278,.83],[3.126,.301,.96],[3.183,.364,1.03],
    [3.261,.376,1.08],[3.332,.313,.98],[3.400,.221,.85],
    [3.428,.248,.94],[3.480,.293,1.04],[3.558,.288,1.08],[3.632,.229,1.03],
    [3.699,.150,.99],[3.762,.086,.93],[3.816,.034,.86],[3.836,0,.86],
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addThreePools(root) {
  const geometry = hollowStoneTower();
  const stone = new MeshStandardMaterial({vertexColors:true,roughness:.96,side:DoubleSide});
  for (const [i,[x,z]] of stoneSites.entries()) {
    const tower = new Mesh(geometry,stone);
    tower.name = `三潭印月石塔 ${i+1}`;
    tower.position.set(x,lakeLevel-.00024,z);
    tower.rotation.y = i*.25+.17;
    tower.scale.setScalar(scale);
    root.add(tower);
  }
}

import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, Float32BufferAttribute, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, OrbitControls, PerspectiveCamera, PlaneGeometry,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from '../../../WestLake/Web/vendor/three-r187.js';
import { seeded, triangulateFootprint } from '../../../WestLake/Web/landscape.js';
import { makeLakeWaterMaterial } from '../../../WestLake/Web/lake-water-material.js';
import { makeWaterAtlas, waterAtlasSpan } from '../../ScenicAnnotator/water-atlas.js';
import geography from './geography.json';
import terrain from './terrain.json';

const { bounds, lake, islands, park, roads, city, pavilion, metersPerUnit } = geography;
const [left, north, right, south] = bounds;
const width = right - left;
const depth = south - north;
const waterHeight = 0.018;
const exaggeration = 2.6;
const islandRings = islands.map(({ outline }) => outline);
const shoreEdges = [lake, ...islandRings].flatMap(points => points.map(([x, z], i) => {
  const next = points[(i + 1) % points.length];
  const dx = next[0] - x;
  const dz = next[1] - z;
  return [x, z, dx, dz, 1 / (dx * dx + dz * dz)];
}));

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const lerp = (a, b, amount) => a + (b - a) * amount;
function smoothstep(a, b, value) {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function inside(x, z, ring) {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) within = !within;
  }
  return within;
}

function shorelineDistance(x, z) {
  let nearest = Infinity;
  for (const [ax, az, dx, dz, inverse] of shoreEdges) {
    const along = clamp(((x - ax) * dx + (z - az) * dz) * inverse, 0, 1);
    const d2 = (x - ax - dx * along) ** 2 + (z - az - dz * along) ** 2;
    if (d2 < nearest) nearest = d2;
  }
  return Math.sqrt(nearest);
}

function wet(x, z) {
  return inside(x, z, lake) && !islandRings.some(ring => inside(x, z, ring));
}

function elevation(x, z) {
  const u = clamp((x - left) / width, 0, 1) * (terrain.width - 1);
  const v = clamp((z - north) / depth, 0, 1) * (terrain.height - 1);
  const a = Math.min(terrain.width - 2, Math.floor(u));
  const b = Math.min(terrain.height - 2, Math.floor(v));
  const index = b * terrain.width + a;
  const low = lerp(terrain.values[index], terrain.values[index + 1], u - a);
  const high = lerp(terrain.values[index + terrain.width], terrain.values[index + terrain.width + 1], u - a);
  return lerp(low, high, v - b);
}

function naturalGround(x, z, distance) {
  const relief = Math.max(0, elevation(x, z) - terrain.lakeLevel);
  return waterHeight + .025 + relief * exaggeration / metersPerUnit * smoothstep(0, .17, distance);
}

const platformGround = naturalGround(...pavilion, shorelineDistance(...pavilion)) + .008;

function ground(x, z, distance = shorelineDistance(x, z)) {
  const original = naturalGround(x, z, distance);
  const terrace = Math.hypot((x - pavilion[0]) / .38, (z - pavilion[1]) / .24);
  return lerp(platformGround, original, smoothstep(.82, 1.56, terrace));
}

function roundedBoundary(inset, radius) {
  const corners = [[left + inset + radius, north + inset + radius], [right - inset - radius, north + inset + radius],
    [right - inset - radius, south - inset - radius], [left + inset + radius, south - inset - radius]];
  return corners.flatMap(([x, z], i) => Array.from({ length: 6 }, (_, k) => {
    const angle = Math.PI + (i + k / 5) * Math.PI / 2;
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
  }));
}

function geometry(positions, indices, colors) {
  const result = new BufferGeometry();
  result.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (colors) result.setAttribute('color', new Float32BufferAttribute(colors, 3));
  if (indices) result.setIndex(indices);
  result.computeVertexNormals();
  return result;
}

const material = (color, other = {}) => new MeshStandardMaterial({ color, roughness: .87, ...other });
const soil = material('#6e6b54', { side: DoubleSide });
const stones = material('#acaa84', { side: DoubleSide });
const plinth = material('#1e4043', { side: DoubleSide, roughness: .68 });

function sideBand(root, rim, lower, upper, style) {
  const positions = [], indices = [];
  for (let i = 0; i < rim.length; i++) {
    const [x, z] = rim[i];
    const [nx, nz] = rim[(i + 1) % rim.length];
    const a = positions.length / 3;
    positions.push(x, lower(x, z), z, nx, lower(nx, nz), nz, nx, upper(nx, nz), nz, x, upper(x, z), z);
    indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  root.add(new Mesh(geometry(positions, indices), style));
}

function cap(root, rings, height, style, tint) {
  const { points, indices } = triangulateFootprint(rings, .23);
  const positions = [], colors = [];
  for (const [x, z] of points) {
    const distance = shorelineDistance(x, z);
    positions.push(x, height(x, z, distance), z);
    if (tint) colors.push(...tint(x, z, distance).toArray());
  }
  root.add(new Mesh(geometry(positions, indices, tint ? colors : null), style));
}

const parkLight = new Color('#96b575');
const parkDark = new Color('#607b50');
const waterfront = new Color('#b5b27d');
const cityLight = new Color('#c4bf9f');
const ridge = new Color('#799567');

function landColor(x, z, distance) {
  const e = Math.max(0, elevation(x, z) - terrain.lakeLevel);
  const grain = .5 + .19 * Math.sin(x * 12.5 + z * 9.2) + .23 * Math.sin(x * 6.2 - z * 8.4);
  if (inside(x, z, park) || distance < .16) {
    return parkLight.clone().lerp(parkDark, clamp(grain * .52 + e * .008, 0, .86))
      .lerp(waterfront, .58 * (1 - smoothstep(0, .10, distance)));
  }
  return cityLight.clone().lerp(ridge, clamp(smoothstep(7, 52, e) * .9 + grain * .22, 0, 1));
}

function buildTerrain(root) {
  const rim = roundedBoundary(.02, .31);
  cap(root, [rim, lake], ground, material('#ffffff', { vertexColors: true }), landColor);
  sideBand(root, rim, () => -.085, ground, soil);
  sideBand(root, roundedBoundary(.005, .32), () => -.13, () => -.084, stones);
  sideBand(root, roundedBoundary(0, .33), () => -.285, () => -.13, plinth);
  cap(root, [roundedBoundary(0, .33)], () => -.28, plinth);
  sideBand(root, lake, () => -.054, () => waterHeight + .025, waterfrontEdge);
  const islandMaterial = material('#ffffff', { vertexColors: true });
  for (const outline of islandRings) {
    cap(root, [outline], ground, islandMaterial, landColor);
    sideBand(root, outline, () => -.03, () => waterHeight + .026, waterfrontEdge);
  }
}

const waterfrontEdge = material('#a6a779', { side: DoubleSide });

function buildWater(root) {
  const atlasSize = Math.max(width, depth);
  const toPixel = ring => ring.map(([x, z]) => [x - left, z - north]);
  const atlas = makeWaterAtlas(width, depth, [{ points: toPixel(lake), kind: 'lake' }], islandRings.map(toPixel));
  const style = makeLakeWaterMaterial(atlas, waterAtlasSpan, { coordinateScale: waterAtlasSpan / atlasSize, masked: true });
  const plane = new PlaneGeometry(atlasSize, atlasSize, 82, 82).rotateX(-Math.PI / 2);
  const surface = new Mesh(plane, style);
  surface.position.set((left + right) / 2, waterHeight, (north + south) / 2);
  root.add(surface);
  return style.uniforms.seconds;
}

function buildRoads(root) {
  for (const [kind, color, halfWidth] of [['street', '#ddceaa', .019], ['park', '#dcc7a0', .018], ['bridge', '#c3aa83', .024]]) {
    const positions = [], indices = [];
    for (const road of roads) {
      if (road.kind !== kind) continue;
      const marks = road.points.filter((p, i, line) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > .001);
      const points = marks.flatMap((p, i) => {
        if (!i) return [p];
        const [x, z] = marks[i - 1];
        const slices = Math.ceil(Math.hypot(p[0] - x, p[1] - z) / .055);
        return Array.from({ length: slices }, (_, step) => [lerp(x, p[0], (step + 1) / slices), lerp(z, p[1], (step + 1) / slices)]);
      });
      const start = positions.length / 3;
      for (const [i, [x, z]] of points.entries()) {
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(points.length - 1, i + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const length = Math.hypot(dx, dz) || 1;
        const y = wet(x, z) ? waterHeight + .042 : ground(x, z) + .012;
        positions.push(x - dz / length * halfWidth, y, z + dx / length * halfWidth,
          x + dz / length * halfWidth, y, z - dx / length * halfWidth);
        if (i) {
          const a = start + 2 * (i - 1);
          indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    }
    if (indices.length) root.add(new Mesh(geometry(positions, indices), material(color, { side: DoubleSide })));
  }
}

function buildCity(root) {
  const random = seeded(2771);
  const houses = new InstancedMesh(new BoxGeometry(1, 1, 1), material('#ffffff'), city.length);
  const dummy = new Object3D();
  const warm = new Color('#c4ba9e'), cool = new Color('#9ca9a2');
  for (const [i, [x, z, w, d, meters]] of city.entries()) {
    const h = meters / metersPerUnit * 1.3;
    dummy.scale.set(w, h, d);
    dummy.position.set(x, ground(x, z) + h * .42, z);
    dummy.updateMatrix();
    houses.setMatrixAt(i, dummy.matrix);
    houses.setColorAt(i, warm.clone().lerp(cool, random()));
  }
  root.add(houses);
}

function buildTrees(root) {
  const random = seeded(5203);
  const trees = [];
  for (let i = 0; i < 8000 && trees.length < 870; i++) {
    const x = lerp(left + .15, right - .15, random()), z = lerp(north + .15, south - .15, random());
    const dx = x - pavilion[0], dz = z - pavilion[1];
    if (Math.hypot(dx, dz) < .41 || (Math.abs(dx) < .33 && dz > 0 && dz < .72) || wet(x, z)) continue;
    const distance = shorelineDistance(x, z);
    if (distance < .036) continue;
    const onIsland = inside(x, z, lake);
    const landscaped = inside(x, z, park);
    const wooded = elevation(x, z) > 22;
    const chance = onIsland ? .95 : landscaped ? .58 : wooded ? .54 : distance < .36 ? .21 : .017;
    if (random() > chance) continue;
    trees.push([x, z, ground(x, z, distance), lerp(.034, .076, random())]);
  }
  const color = ['#587d52', '#71894f', '#92a664', '#a8ae66', '#496f4a'].map(hex => new Color(hex));
  const crown = new InstancedMesh(new IcosahedronGeometry(1, 1), material('#ffffff', { roughness: .96 }), trees.length);
  const trunks = new InstancedMesh(new CylinderGeometry(.005, .008, 1, 5), material('#766c53'), trees.length);
  const dummy = new Object3D();
  for (const [i, [x, z, y, s]] of trees.entries()) {
    dummy.position.set(x, y + s * .59, z);
    dummy.scale.set(1, s * 1.18, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = y + s * 1.21;
    dummy.scale.set(s * lerp(.64, .94, random()), s * lerp(.82, 1.46, random()), s * lerp(.7, .99, random()));
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.updateMatrix();
    crown.setMatrixAt(i, dummy.matrix);
    crown.setColorAt(i, color[Math.floor(random() * color.length)]);
  }
  root.add(trunks, crown);
}

const stone = material('#ada69a');
const apron = material('#d4c4a9');
const wood = material('#713d2e');
const shadowWood = material('#392c27');
const roof = material('#ffffff', { vertexColors: true, side: DoubleSide });
const tileColor = new Color('#574f49'), tileGlow = new Color('#89766a');

function box(root, style, w, h, d, x, y, z) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), style);
  mesh.position.set(x, y, z);
  root.add(mesh);
  return mesh;
}

function tiledRoof(root, w, d, y, rise) {
  const positions = [], indices = [], colors = [];
  const rows = 24, across = 90;
  for (let row = 0; row <= rows; row++) {
    const v = 2 * row / rows - 1;
    const edge = Math.abs(v);
    for (let column = 0; column <= across; column++) {
      const u = 2 * column / across - 1;
      const ridged = (.5 + .5 * Math.cos(column * 2 * Math.PI / 3));
      const eave = .019 * edge ** 5 * Math.abs(u) ** 5;
      positions.push(u * w / 2 * (.75 + .25 * edge),
        y + rise * (1 - edge) ** 1.40 + eave + ridged * .0021,
        v * d / 2 + Math.sign(v) * eave * .36);
      colors.push(...tileColor.clone().lerp(tileGlow, .14 + .29 * ridged + .10 * Math.sin(row * 1.14)).toArray());
      if (row && column) {
        const a = row * (across + 1) + column;
        indices.push(a, a - 1, a - across - 2, a, a - across - 2, a - across - 1);
      }
    }
  }
  root.add(new Mesh(geometry(positions, indices, colors), roof));
  box(root, shadowWood, w * .78, .008, .014, 0, y + rise + .003, 0);
}

function pavilionBuilding(w, d, plaque = false) {
  const group = new Group();
  const beam = .015, pillar = .085;
  box(group, apron, w * 1.05, .019, d * 1.08, 0, .014, 0);
  box(group, stone, w * 1.10, .012, d * 1.14, 0, .005, 0);
  const pos = [-.38, -.13, .13, .38];
  for (const nx of pos) for (const nz of [-.36, .36]) {
    const x = nx * w, z = nz * d;
    const column = new Mesh(new CylinderGeometry(.0047, .0057, pillar, 9), wood);
    column.position.set(x, .022 + pillar / 2, z);
    group.add(column);
    const base = new Mesh(new CylinderGeometry(.008, .009, .008, 10), stone);
    base.position.set(x, .025, z);
    group.add(base);
  }
  box(group, shadowWood, w * .94, beam, d * .83, 0, .111, 0);
  box(group, wood, w * .96, .008, d * .85, 0, .117, 0);
  tiledRoof(group, w * 1.20, d * 1.24, .122, .057);
  if (plaque) {
    const sign = document.createElement('canvas');
    sign.width = 264;
    sign.height = 72;
    const c = sign.getContext('2d');
    c.fillStyle = '#243331';
    c.fillRect(0, 0, sign.width, sign.height);
    c.strokeStyle = '#a48042';
    c.lineWidth = 3;
    c.strokeRect(4, 4, 256, 64);
    c.fillStyle = '#e6c47f';
    c.font = 'bold 41px serif';
    c.textAlign = 'center';
    c.fillText('臺武閱古', 132, 50);
    const map = new CanvasTexture(sign);
    map.colorSpace = SRGBColorSpace;
    const board = new Mesh(new PlaneGeometry(w * .40, .026), new MeshBasicMaterial({ map }));
    board.position.set(0, .097, d * .423);
    group.add(board);
  }
  return group;
}

function buildPavilion(root) {
  const [x, z] = pavilion;
  const y = ground(x, z);
  const group = new Group();
  group.position.set(x, y + .013, z);
  group.rotation.y = -.12;
  box(group, stone, .49, .075, .252, 0, -.006, 0);
  box(group, apron, .47, .012, .238, 0, .035, 0);
  for (let i = 0; i < 3; i++) box(group, stone, .126, .013, .03, 0, .027 - i * .010, .123 + i * .022);
  const hall = pavilionBuilding(.248, .154, true);
  hall.position.set(0, .042, -.014);
  group.add(hall);
  for (const direction of [-1, 1]) {
    const side = pavilionBuilding(.206, .143);
    side.position.set(direction * .172, .041, .018);
    side.scale.setScalar(.46);
    group.add(side);
  }
  root.add(group);
  return new Vector3(x, y + .295, z);
}

const pickPoints = {
  liang: [118.7893, 32.07945],
  cui: [118.7945, 32.07810],
  huan: [118.78625, 32.07308],
  ying: [118.78902, 32.07388],
  ling: [118.79430, 32.07040],
};
const lonScale = 111320 * Math.cos(32.0745 * Math.PI / 180);
function anchorAt([lon, lat]) {
  const x = (lon - 118.7955) * lonScale / metersPerUnit;
  const z = (32.0745 - lat) * 110900 / metersPerUnit;
  return new Vector3(x, ground(x, z) + .19, z);
}

export function createViewer(canvas, updateMarkers) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.20;
  const scene = new Scene();
  const sun = new DirectionalLight('#fff0d3', 2.45);
  sun.position.set(-5, 8, 4);
  const sky = new HemisphereLight('#e5f5ff', '#8b9679', 2.0);
  const rim = new DirectionalLight('#acdcea', .56);
  rim.position.set(5, 4, -7);
  scene.add(sky, sun, rim);
  const root = new Group();
  scene.add(root);
  buildTerrain(root);
  const time = buildWater(root);
  buildRoads(root);
  buildCity(root);
  buildTrees(root);
  const pavilionAnchor = buildPavilion(root);
  const anchors = { pavilion: pavilionAnchor, ...Object.fromEntries(Object.entries(pickPoints).map(([id, point]) => [id, anchorAt(point)])) };

  const camera = new PerspectiveCamera(36, 1, .025, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.minDistance = .48;
  controls.maxDistance = 36;
  controls.maxPolarAngle = Math.PI * .465;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = true;
  let view = 'scene';
  let focused = null;
  let screenWidth = 0, screenHeight = 0, lastFrame = -Infinity;
  let contextLost = false;

  function render() {
    if (!shown || !screenWidth || !screenHeight || contextLost) return;
    renderer.render(scene, camera);
    const labels = {};
    for (const [key, anchor] of Object.entries(anchors)) {
      if (focused && focused !== key) { labels[key] = null; continue; }
      const p = anchor.clone().project(camera);
      labels[key] = p.z > 1 || p.z < -1 || Math.abs(p.x) > .89 || Math.abs(p.y) > .90 ? null
        : [(p.x + 1) * screenWidth / 2, (1 - p.y) * screenHeight / 2];
    }
    updateMarkers(labels, controls.getAzimuthalAngle());
  }

  function pose() {
    const fit = Math.max(1, 1.23 / camera.aspect);
    if (focused) {
      const spot = anchors[focused];
      controls.target.set(spot.x, Math.max(.06, spot.y - .14), spot.z);
      const angle = focused === 'pavilion' ? new Vector3(.24, .55, .65) : new Vector3(.74, .71, 1.4);
      camera.position.copy(controls.target).add(angle.multiplyScalar(fit));
    } else if (view === 'top') {
      controls.target.set(.07, .010, -.03);
      camera.position.set(.07, 15.6 * fit, -.029);
    } else {
      controls.target.set(.08, .045, -.04);
      camera.position.set(3.8 * fit, 10.55 * fit, 11.1 * fit);
    }
    controls.update();
    render();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const oldAspect = camera.aspect;
    screenWidth = w;
    screenHeight = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (Math.abs(oldAspect - camera.aspect) > .12) pose();
    else render();
  }

  controls.addEventListener('change', render);
  canvas.addEventListener('webglcontextlost', () => { contextLost = true; });
  canvas.addEventListener('webglcontextrestored', () => { contextLost = false; render(); });
  new ResizeObserver(resize).observe(canvas);
  resize();
  pose();
  renderer.setAnimationLoop(now => {
    if (motion.matches || !shown || document.hidden || contextLost || now - lastFrame < 1000 / 26) return;
    lastFrame = now;
    time.value = now / 1000;
    render();
  });
  return {
    setView(next) {
      shown = next !== 'map';
      if (!shown) return;
      view = next;
      focused = null;
      resize();
      pose();
    },
    focus(id) {
      if (!anchors[id]) return;
      view = 'scene';
      focused = id;
      pose();
    },
    reset() { focused = null; pose(); },
    zoom(factor) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(offset.setLength(distance));
      controls.update();
      render();
    },
  };
}

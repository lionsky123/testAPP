import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D, OrbitControls, PerspectiveCamera, PlaneGeometry,
  Raycaster, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer,
} from '../../../WestLake/Web/vendor/three-r187.js';
import earcut from '../../../WestLake/Web/vendor/earcut-3.2.4.js';
import { makeStoneArch } from '../../../WestLake/Web/broken-bridge.js';
import { seeded } from '../../../WestLake/Web/landscape.js';
import { makeLakeWaterMaterial } from '../../../WestLake/Web/lake-water-material.js';
import { makeWaterAtlas, waterAtlasSpan } from '../../ScenicAnnotator/water-atlas.js';
import scenicWaterSurface from '../../ScenicAnnotator/water-surface.js';
import { basemap, boundary, bridge, islands, lakes, mapLabels, paths, waterRegions } from './scene-data.js';

const pixelScale = 0.01;
const shoreHeight = 0.14;
const waterHeight = 0.086;
const causewayDeck = 0.15;
const relief = [
  { center: [28, 251], rx: 24, rz: 46, rise: 0.25 },
  { center: [194, 461], rx: 26, rz: 31, rise: 0.26 },
  { center: [283, 170], rx: 31, rz: 16, rise: 0.17 },
  { center: [390, 454], rx: 23, rz: 13, rise: 0.11 },
];

function fromPixel([x, y], elevation = 0) {
  return new Vector3((x - basemap.width / 2) * pixelScale, elevation, (y - basemap.height / 2) * pixelScale);
}

function polygonOutline(points, holes, height) {
  const outline = points.slice();
  const starts = [];
  for (const hole of holes) {
    starts.push(outline.length);
    outline.push(...hole);
  }
  const positions = outline.flatMap(point => fromPixel(point, height).toArray());
  // Earcut produces counterclockwise triangles in the map's X/Z plane.
  const indices = earcut(outline.flat(), starts).reverse();
  return { positions, indices };
}

function surface(points, height, holes = []) {
  const { positions, indices } = polygonOutline(points, holes, height);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function slice(points, bottom, thickness, topColor, sideColor, holes = []) {
  const top = bottom + thickness;
  const { positions, indices } = polygonOutline(points, holes, top);
  const capIndices = indices.length;
  for (const ring of [points, ...holes]) {
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const start = positions.length / 3;
      for (const [point, height] of [[a, top], [b, top], [b, bottom], [a, bottom]]) {
        positions.push(...fromPixel(point, height).toArray());
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.addGroup(0, capIndices, 0);
  geometry.addGroup(capIndices, indices.length - capIndices, 1);
  const material = [
    new MeshStandardMaterial({ color: topColor, roughness: 0.92 }),
    new MeshStandardMaterial({ color: sideColor, roughness: 0.88, side: DoubleSide }),
  ];
  return new Mesh(geometry, material);
}

function contains(polygon, x, y) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i];
    const [c, d] = polygon[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
  }
  return inside;
}

function hillHeight(radius, rise) {
  return rise * Math.max(0, 1 - radius * radius) ** 2.25;
}

function terrainHeight(x, y) {
  return shoreHeight + Math.max(0, ...relief.map(hill =>
    hillHeight(Math.hypot((x - hill.center[0]) / hill.rx, (y - hill.center[1]) / hill.rz), hill.rise)));
}

function addRelief(root, hill) {
  const positions = [];
  const colors = [];
  const indices = [];
  const segments = 32;
  const rings = 10;
  const grass = new Color('#8da579');
  const crest = new Color('#648457');
  const point = (radius, angle) => {
    const x = hill.center[0] + hill.rx * radius * Math.cos(angle);
    const y = hill.center[1] + hill.rz * radius * Math.sin(angle);
    const above = hillHeight(radius, hill.rise);
    const world = fromPixel([x, y], shoreHeight + 0.0015 + above);
    positions.push(world.x, world.y, world.z);
    const color = grass.clone().lerp(crest, Math.min(0.88, above / hill.rise));
    colors.push(color.r, color.g, color.b);
  };
  point(0, 0);
  for (let ring = 1; ring <= rings; ring += 1) {
    for (let column = 0; column < segments; column += 1) point(ring / rings, column * Math.PI * 2 / segments);
  }
  for (let column = 0; column < segments; column += 1) {
    const next = (column + 1) % segments;
    indices.push(0, 1 + next, 1 + column);
    for (let ring = 1; ring < rings; ring += 1) {
      const a = 1 + (ring - 1) * segments + column;
      const b = 1 + (ring - 1) * segments + next;
      indices.push(a, b, b + segments, a, b + segments, a + segments);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  root.add(new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
}

function addGroundingShadow(root) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(28,48,37,.4)');
  gradient.addColorStop(0.55, 'rgba(28,48,37,.22)');
  gradient.addColorStop(1, 'rgba(28,48,37,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const material = new MeshStandardMaterial({
    map: new CanvasTexture(canvas), transparent: true, depthWrite: false, roughness: 1,
  });
  const shadow = new Mesh(new PlaneGeometry(9, 8), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.405;
  root.add(shadow);
}

function addTerrain(root) {
  addGroundingShadow(root);
  const lower = slice(boundary, -0.34, 0.18, '#344b3e', '#2a3e35');
  lower.scale.set(1.025, 1, 1.025);
  const trim = slice(boundary, -0.164, 0.032, '#b4a278', '#a39369');
  trim.scale.set(1.021, 1, 1.021);
  const soil = slice(boundary, -0.134, 0.145, '#7e8866', '#5b6350');
  soil.scale.set(1.009, 1, 1.009);
  root.add(lower, trim, soil);
  root.add(slice(boundary, 0.012, shoreHeight - 0.012, '#8da579', '#786c52', lakes));
  for (const hill of relief) addRelief(root, hill);
  for (const island of islands) {
    root.add(slice(island, waterHeight - 0.011, 0.063, '#94aa78', '#8b8062'));
  }
}

const waterVertexShader = `
  varying vec3 world;
  void main() {
    vec4 point = modelMatrix * vec4(position, 1.0);
    world = point.xyz;
    gl_Position = projectionMatrix * viewMatrix * point;
  }
`;

const waterFragmentShader = `
  uniform float time;
  uniform float speed;
  uniform float waveStrength;
  uniform float glintStrength;
  uniform float river;
  uniform vec2 flow;
  uniform vec3 deep;
  uniform vec3 light;
  varying vec3 world;

  void main() {
    vec2 across = vec2(-flow.y, flow.x);
    vec2 p = vec2(dot(world.xz, flow), dot(world.xz, across));
    float motion = time * speed;
    float bend = sin(p.y * 12.3 + .7 * sin(p.x * 5.1));
    float broad = p.x * mix(37.0, 55.0, river) + p.y * 11.0 + bend * 1.3 - motion * 5.8;
    float fine = p.x * mix(68.0, 93.0, river) - p.y * 27.0 + .95 * sin(p.x * 8.1) - motion * 8.4;
    float crossWave = p.x * 26.3 + p.y * 59.0 + sin(p.y * 6.0) - motion * 4.0;
    vec2 slope = waveStrength * (flow * (.27 * cos(broad) + .16 * cos(fine))
      + across * (.13 * cos(broad) - .14 * cos(fine) + .12 * cos(crossWave)));
    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 eye = normalize(cameraPosition - world);
    vec3 sun = normalize(vec3(-.42, .77, -.45));
    float reflection = max(dot(reflect(-eye, normal), sun), 0.0);
    float spark = pow(reflection, 76.0);
    float sheen = pow(reflection, 13.0);
    float brokenCrests = smoothstep(.49, .96, sin(broad)) * smoothstep(.27, .95, sin(fine + p.y * 88.5));
    float shimmer = brokenCrests * smoothstep(.48, .86, cos(crossWave * .49 + bend));
    float basin = .41 + .19 * sin(world.x * 1.85 + world.z * 1.16) + .12 * cos(world.x * 1.15 - world.z * 2.60);
    float tint = clamp(basin + waveStrength * (.12 * sin(broad) + .075 * sin(fine)), 0.0, 1.0);
    vec3 color = mix(deep, light, tint);
    color += glintStrength * vec3(1.0, .94, .72) *
      (.64 * spark + .19 * sheen + waveStrength * (.29 + .74 * sheen) * shimmer);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function addWater(root) {
  const time = { value: 0 };
  const sharedRegions = waterRegions.filter(({ profile }) => profile.renderer === scenicWaterSurface.renderer);
  if (sharedRegions.length) {
    const coordinateScale = waterAtlasSpan / (Math.max(basemap.width, basemap.height) * pixelScale);
    const span = waterAtlasSpan / coordinateScale;
    const shapes = sharedRegions.map(({ outline, profile }) => ({ points: outline, kind: profile.kind }));
    const atlas = makeWaterAtlas(basemap.width, basemap.height, shapes, islands);
    const material = makeLakeWaterMaterial(atlas, waterAtlasSpan, { coordinateScale, masked: true });
    material.uniforms.seconds = time;
    const geometry = new PlaneGeometry(span, span, 72, 72).rotateX(-Math.PI / 2);
    const mesh = new Mesh(geometry, material);
    mesh.position.y = waterHeight;
    root.add(mesh);
  }
  for (const { outline, profile } of waterRegions) {
    if (profile.renderer === scenicWaterSurface.renderer) continue;
    const river = profile.kind === 'river';
    const material = new ShaderMaterial({
      uniforms: {
        time,
        speed: { value: profile.speed },
        waveStrength: { value: profile.waveStrength },
        glintStrength: { value: profile.glintStrength },
        flow: { value: new Vector2(...scenicWaterSurface.flowVector(profile)) },
        river: { value: river ? 1 : 0 },
        deep: { value: new Color(river ? '#237689' : '#2c7686') },
        light: { value: new Color(river ? '#63b0b4' : '#7cb7b8') },
      },
      vertexShader: waterVertexShader,
      fragmentShader: waterFragmentShader,
    });
    root.add(new Mesh(surface(outline, waterHeight), material));
  }
  return time;
}

function ribbon(points, width, height, color) {
  const positions = [];
  const indices = [];
  const world = points.map(point => fromPixel(point));
  for (let i = 0; i < world.length; i += 1) {
    const center = world[i];
    const prev = world[Math.max(0, i - 1)];
    const next = world[Math.min(i + 1, world.length - 1)];
    const nxz = new Vector2(next.z - prev.z, prev.x - next.x).normalize().multiplyScalar(width / 2);
    positions.push(center.x - nxz.x, height, center.z - nxz.y, center.x + nxz.x, height, center.z + nxz.y);
    if (i > 0) {
      const j = 2 * i;
      indices.push(j - 2, j - 1, j + 1, j - 2, j + 1, j);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.94, side: DoubleSide }));
}

function addPaths(root) {
  for (const path of paths) {
    if (path.type === 'causeway') {
      root.add(ribbon(path.points, 0.092, 0.147, '#a39e7a'));
      root.add(ribbon(path.points, 0.052, causewayDeck, '#dfc89d'));
    } else {
      root.add(ribbon(path.points, 0.039, 0.147, '#d2bd97'));
    }
  }
}

function addTrees(root) {
  const random = seeded(84177);
  const trees = [];
  const clusters = [
    { x: 43, y: 253, rx: 42, ry: 70, count: 68 }, { x: 112, y: 358, rx: 47, ry: 88, count: 42 },
    { x: 209, y: 467, rx: 74, ry: 66, count: 55 }, { x: 285, y: 171, rx: 46, ry: 18, count: 44 },
    { x: 398, y: 458, rx: 39, ry: 27, count: 20 }, { x: 482, y: 251, rx: 42, ry: 195, count: 38 },
  ];
  for (const group of clusters) {
    for (let tries = 0, accepted = 0; tries < group.count * 12 && accepted < group.count; tries += 1) {
      const x = group.x + (random() * 2 - 1) * group.rx;
      const y = group.y + (random() * 2 - 1) * group.ry;
      if (!contains(boundary, x, y) || lakes.some(lake => contains(lake, x, y))) continue;
      if (Math.hypot(x - bridge.center[0], y - bridge.center[1]) < 17) continue;
      trees.push([x, y, terrainHeight(x, y), 0.061 + random() * 0.080]);
      accepted += 1;
    }
  }
  for (const [x, y] of [[320, 348], [329, 337], [347, 349], [339, 360], [322, 242], [287, 244]]) {
    trees.push([x, y, 0.14, 0.082 + random() * 0.022]);
  }
  const dummy = new Object3D();
  const shades = ['#3f684a', '#506f4a', '#647f50', '#79925b', '#577a55', '#678b58'];
  const trunks = new InstancedMesh(
    new CylinderGeometry(0.24, 0.42, 1, 5), new MeshStandardMaterial({ color: '#675742', roughness: 1 }), trees.length,
  );
  const tops = new InstancedMesh(
    new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ roughness: 0.96, flatShading: true }), trees.length * 2,
  );
  for (const [i, [x, y, elevation, size]] of trees.entries()) {
    const base = fromPixel([x, y], elevation);
    dummy.position.set(base.x, base.y + size * 0.32, base.z);
    dummy.scale.set(size * 0.22, size * 0.64, size * 0.22);
    dummy.rotation.set(0, random() * Math.PI, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    for (let layer = 0; layer < 2; layer += 1) {
      const branch = i * 2 + layer;
      const spread = size * (0.49 - layer * 0.11);
      dummy.position.set(base.x + (layer ? size * 0.15 : 0), base.y + size * (0.88 + layer * 0.34), base.z);
      dummy.scale.set(spread, size * (0.59 - layer * 0.21), spread);
      dummy.rotation.y += random() * 2;
      dummy.updateMatrix();
      tops.setMatrixAt(branch, dummy.matrix);
      tops.setColorAt(branch, new Color(shades[Math.floor(random() * shades.length)]));
    }
  }
  root.add(trunks, tops);
}

function bridgeDetails(root) {
  const unit = new Object3D();
  const parts = new Map();
  const geometries = {
    box: new BoxGeometry(1, 1, 1),
    column: new CylinderGeometry(0.5, 0.5, 1, 5),
    octagon: new CylinderGeometry(0.5, 0.5, 1, 8),
    spire: new CylinderGeometry(0.12, 0.5, 1, 6),
  };
  const material = new MeshStandardMaterial({ roughness: 0.95 });
  const props = {
    add(kind, color, x, y, z, sx, sy, sz, angle = 0, lean = 0) {
      if (!parts.has(kind)) parts.set(kind, []);
      unit.position.set(x, y, z);
      unit.rotation.set(0, angle, lean, 'YXZ');
      unit.scale.set(sx, sy, sz);
      unit.updateMatrix();
      parts.get(kind).push({ color, matrix: unit.matrix.clone() });
    },
  };
  const length = 0.06;
  const modelScale = bridge.lengthPixels * pixelScale / length;
  const modelWidth = length * bridge.widthPixels / bridge.lengthPixels;
  const approach = (causewayDeck - root.position.y) / modelScale;
  const deck = t => approach + length * bridge.deckRiseRatio * Math.sin(Math.PI * t) ** 1.18;
  const arch = makeStoneArch([[-length / 2, 0], [length / 2, 0]], props, {
    name: bridge.name, width: modelWidth, deck, span: length * bridge.archHalfSpanRatio,
    rise: length * bridge.archRiseRatio, spring: length * bridge.archSpringRatio, foundation: -0.012,
    sections: 14, railHeight: 0.0028,
  });
  arch.material.color.set('#fff3dd');
  root.add(arch);
  for (const [kind, copies] of parts.entries()) {
    const instances = new InstancedMesh(geometries[kind], material, copies.length);
    for (const [index, { color, matrix }] of copies.entries()) {
      instances.setMatrixAt(index, matrix);
      instances.setColorAt(index, color);
    }
    root.add(instances);
  }
  root.scale.setScalar(modelScale);
}

function addBridge(root) {
  const model = new Group();
  model.name = bridge.id;
  model.position.copy(fromPixel(bridge.center, waterHeight + 0.002));
  model.rotation.y = -bridge.headingDegrees * Math.PI / 180;
  bridgeDetails(model);
  root.add(model);
  const circle = radius => Array.from({ length: 42 }, (_, index) => {
    const angle = index * Math.PI * 2 / 42;
    return [bridge.center[0] + Math.cos(angle) * radius, bridge.center[1] + Math.sin(angle) * radius];
  });
  const ring = new Mesh(surface(circle(15.8), waterHeight + 0.006, [circle(13.8)]),
    new MeshStandardMaterial({ color: '#d9b366', roughness: 0.67 }));
  root.add(ring);
  return { model, ring };
}

export function createDiorama(canvas, { positionMarkers, onSelect }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.setClearColor(0xffffff, 0);
  const scene = new Scene();
  const fill = new HemisphereLight('#fbffe9', '#879e86', 2.12);
  const light = new DirectionalLight('#fff4db', 2.38);
  light.position.set(-3, 7, -2);
  const sideLight = new DirectionalLight('#ffdfb6', 0.66);
  sideLight.position.set(3, 4, 5);
  scene.add(fill, light, sideLight);
  const world = new Group();
  scene.add(world);
  addTerrain(world);
  const time = addWater(world);
  addPaths(world);
  addTrees(world);
  const { model, ring } = addBridge(world);
  const camera = new PerspectiveCamera(37, 1, 0.02, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 0.45;
  controls.maxDistance = 24;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.zoomSpeed = 0.85;
  const labels = mapLabels.map(item => fromPixel(item.point, 0.25));
  const anchor = fromPixel(bridge.center, 0.255);
  const raycaster = new Raycaster();
  const cursor = new Vector2();
  let visible = true;
  let compact = false;
  let preset = 'overview';
  let lastFrame = -Infinity;
  let pointerStart;
  let width = 0;
  let height = 0;

  function screen(position) {
    const point = position.clone().project(camera);
    if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 0.9 || Math.abs(point.y) > 0.93) return null;
    return [(point.x + 1) * width / 2, (1 - point.y) * height / 2];
  }

  function render() {
    if (!visible || !width || !height) return;
    const distance = camera.position.distanceTo(controls.target);
    renderer.render(scene, camera);
    positionMarkers(preset === 'bridge' && distance < 1.8 ? null : screen(anchor),
      distance < 3.5 ? labels.map(() => null) : labels.map(screen));
  }

  function setView(next) {
    preset = next;
    const narrow = Math.max(1, 1.13 / Math.max(camera.aspect, 0.5));
    ring.visible = next !== 'bridge';
    if (next === 'bridge') {
      controls.target.copy(fromPixel(bridge.center, 0.132));
      const distance = bridge.lengthPixels / 38;
      camera.position.copy(controls.target).add(new Vector3(0.64, 0.37, 0.77).multiplyScalar(narrow * distance));
    } else if (next === 'top') {
      controls.target.set(-0.19, 0.03, 0.10);
      camera.position.copy(controls.target).add(new Vector3(0, 9.6 * narrow, 0.001));
    } else {
      controls.target.set(-0.14, 0.0, 0.05);
      camera.position.copy(controls.target).add(new Vector3(3.3, 5.7, 6.15).multiplyScalar(narrow));
    }
    controls.update();
    render();
  }

  function resize() {
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    if (!nextWidth || !nextHeight) return;
    width = nextWidth;
    height = nextHeight;
    const wasCompact = compact;
    camera.aspect = width / height;
    compact = camera.aspect < 1.13;
    renderer.setSize(width, height, false);
    camera.updateProjectionMatrix();
    if (compact !== wasCompact) setView(preset);
    else render();
  }

  controls.addEventListener('change', render);
  canvas.addEventListener('pointerdown', event => {
    pointerStart = event.isPrimary && event.button === 0 ? [event.clientX, event.clientY] : undefined;
  });
  canvas.addEventListener('pointercancel', () => { pointerStart = undefined; });
  canvas.addEventListener('pointerup', event => {
    const start = pointerStart;
    pointerStart = undefined;
    if (!start || !event.isPrimary || Math.hypot(start[0] - event.clientX, start[1] - event.clientY) > 6) return;
    const rect = canvas.getBoundingClientRect();
    cursor.set((event.clientX - rect.left) * 2 / width - 1, 1 - (event.clientY - rect.top) * 2 / height);
    raycaster.setFromCamera(cursor, camera);
    if (raycaster.intersectObject(model, true).length) onSelect();
  });
  new ResizeObserver(resize).observe(canvas);
  resize();
  setView('overview');

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    renderer.setAnimationLoop(now => {
      if (!visible || document.hidden || now - lastFrame < 1000 / 27) return;
      lastFrame = now;
      time.value = now * 0.001;
      render();
    });
  }
  return {
    setView,
    setVisible(next) {
      visible = next;
      if (visible) resize();
    },
    zoom(factor) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = Math.max(controls.minDistance, Math.min(controls.maxDistance, offset.length() * factor));
      camera.position.copy(controls.target).add(offset.setLength(distance));
      controls.update();
      render();
    },
  };
}

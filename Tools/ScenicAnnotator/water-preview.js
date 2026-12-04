import {
  ACESFilmicToneMapping, Mesh, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer,
} from '../../WestLake/Web/vendor/three-r187.js';
import { makeLakeWaterMaterial } from '../../WestLake/Web/lake-water-material.js';
import { makeWaterAtlas, waterAtlasSpan } from './water-atlas.js';

export function createWaterPreview(canvas, refresh) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let renderer, scene, camera, material, atlas;
  let unavailable = false;
  let contextLost = false;
  let enabled = false;
  let previous;
  let frame = 0;
  let paintedAt = -Infinity;

  function paint(now) {
    paintedAt = now;
    material.uniforms.seconds.value = reducedMotion.matches ? 0 : now / 1000;
    renderer.render(scene, camera);
  }

  function schedule() {
    if (frame || !enabled || document.hidden || reducedMotion.matches) return;
    frame = requestAnimationFrame(now => {
      frame = 0;
      if (enabled && !document.hidden && !reducedMotion.matches && now - paintedAt >= 1000 / 24) paint(now);
      schedule();
    });
  }

  function initialize() {
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch {
      unavailable = true;
      return;
    }
    renderer.toneMapping = ACESFilmicToneMapping;
    scene = new Scene();
    camera = new PerspectiveCamera();
    camera.position.y = 2;
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    material = makeLakeWaterMaterial(null, waterAtlasSpan, {
      masked: true,
      previewDirection: new Vector3(0.48, 1.31, 1.55).normalize(),
    });
    const geometry = new PlaneGeometry(waterAtlasSpan, waterAtlasSpan).rotateX(-Math.PI / 2);
    scene.add(new Mesh(geometry, material));
  }

  function hide() {
    enabled = false;
    canvas.hidden = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    return false;
  }

  function update(next) {
    const { width, height, ratio, mapWidth, mapHeight, waters, islands, x, y, scale } = next;
    if (!width || !height || !waters.length || unavailable || contextLost) return hide();
    if (!renderer) initialize();
    if (!renderer) return hide();
    if (!previous || width !== previous.width || height !== previous.height || ratio !== previous.ratio) {
      renderer.setDrawingBufferSize(width, height, ratio);
    }
    const sameShapes = previous && mapWidth === previous.mapWidth && mapHeight === previous.mapHeight
      && waters.length === previous.waters.length && islands.length === previous.islands.length
      && waters.every(({ points, kind }, i) => points === previous.waters[i].points && kind === previous.waters[i].kind)
      && islands.every((points, i) => points === previous.islands[i]);
    if (!sameShapes) {
      atlas?.dispose();
      atlas = makeWaterAtlas(mapWidth, mapHeight, waters, islands);
      material.uniforms.shore.value = atlas;
    }
    const unitsPerPixel = waterAtlasSpan / Math.max(mapWidth, mapHeight);
    const unitsPerScreenPixel = unitsPerPixel / scale;
    const left = -x * unitsPerScreenPixel - mapWidth * unitsPerPixel / 2;
    const top = y * unitsPerScreenPixel + mapHeight * unitsPerPixel / 2;
    // Use a top-down projection to keep the 3D shader registered to the flat basemap.
    camera.projectionMatrix.makeOrthographic(left, left + width * unitsPerScreenPixel,
      top, top - height * unitsPerScreenPixel, 0.01, 4);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const hadPreview = enabled;
    enabled = true;
    canvas.hidden = false;
    if (!hadPreview || !sameShapes || ['width', 'height', 'ratio', 'x', 'y', 'scale'].some(key => next[key] !== previous[key])) {
      paint(performance.now());
    }
    previous = next;
    schedule();
    return true;
  }

  document.addEventListener('visibilitychange', schedule);
  reducedMotion.addEventListener('change', () => {
    if (enabled) paint(performance.now());
    schedule();
  });
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    refresh();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    refresh();
  });
  return { update };
}

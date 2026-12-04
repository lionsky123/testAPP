import { DataTexture, LinearFilter } from '../../WestLake/Web/vendor/three-r187.js';

export const waterAtlasSpan = 1.4;
const size = 768;
const shorelineDistance = 0.16;

function fillPolygon(context, points) {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
  context.fill();
}

export function makeWaterAtlas(width, height, waters, islands) {
  const mask = document.createElement('canvas');
  mask.width = mask.height = size;
  const context = mask.getContext('2d', { willReadFrequently: true });
  const scale = size / Math.max(width, height);
  context.setTransform(scale, 0, 0, scale, (size - width * scale) / 2, (size - height * scale) / 2);
  for (const { points, kind } of waters) {
    context.fillStyle = kind === 'river' ? '#999' : '#fff';
    fillPolygon(context, points);
  }
  context.globalCompositeOperation = 'destination-out';
  for (const points of islands) fillPolygon(context, points);
  const rgba = context.getImageData(0, 0, size, size).data;
  const distance = new Uint16Array(size * size);

  // A two-pass chamfer distance gives the shader shallower, softer waves near the shore.
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      if (rgba[4 * i + 3] < 128) continue;
      distance[i] = Math.min(distance[i - 1] + 3, distance[i - size] + 3,
        distance[i - size - 1] + 4, distance[i - size + 1] + 4);
    }
  }
  for (let y = size - 2; y > 0; y--) {
    for (let x = size - 2; x > 0; x--) {
      const i = y * size + x;
      distance[i] = Math.min(distance[i], distance[i + 1] + 3, distance[i + size] + 3,
        distance[i + size - 1] + 4, distance[i + size + 1] + 4);
    }
  }

  // R is shoreline distance, G is antialiased water coverage, B is wave exposure.
  const bytes = new Uint8Array(rgba.length);
  const depthScale = 255 * waterAtlasSpan / (3 * size * shorelineDistance);
  for (let i = 0; i < distance.length; i++) {
    const offset = 4 * i;
    bytes[offset] = Math.min(255, Math.round(distance[i] * depthScale));
    bytes[offset + 1] = rgba[offset + 3];
    bytes[offset + 2] = rgba[offset];
    bytes[offset + 3] = 255;
  }
  const texture = new DataTexture(bytes, size, size);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

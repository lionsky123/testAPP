'use strict';

(function exposeWaterSurface() {
  const presets = Object.freeze({
    lake: Object.freeze({ kind: 'lake', waveStrength: 0.43, glintStrength: 0.72, speed: 0.29, directionDegrees: 115 }),
    river: Object.freeze({ kind: 'river', waveStrength: 0.54, glintStrength: 0.58, speed: 0.63, directionDegrees: 90 }),
  });
  const fraction = (value, fallback) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  const renderer = 'west-lake';

  function automatic(surface) {
    return { kind: surface?.kind === 'river' ? 'river' : 'lake', renderer };
  }

  function normalize(surface) {
    if (surface?.renderer === renderer) return automatic(surface);
    const kind = surface?.kind === 'river' ? 'river' : 'lake';
    const base = presets[kind];
    const heading = surface?.directionDegrees;
    return {
      kind,
      waveStrength: fraction(surface?.waveStrength, base.waveStrength),
      glintStrength: fraction(surface?.glintStrength, base.glintStrength),
      speed: fraction(surface?.speed, base.speed),
      directionDegrees: Number.isFinite(heading) ? ((heading % 360) + 360) % 360 : base.directionDegrees,
    };
  }

  function flowVector(surface) {
    const angle = surface.directionDegrees * Math.PI / 180;
    return [Math.sin(angle), -Math.cos(angle)];
  }

  const api = { automatic, normalize, flowVector, renderer };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.scenicWaterSurface = api;
})();

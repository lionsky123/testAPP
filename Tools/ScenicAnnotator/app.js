'use strict';

const element = id => document.getElementById(id);
const canvas = element('map-canvas');
const context = canvas.getContext('2d');
const baseCanvas = element('basemap-canvas');
const baseContext = baseCanvas.getContext('2d');
const waterPreview = ScenicWaterPreview.createWaterPreview(element('water-canvas'), redraw);
const stage = element('map-stage');
const supportedImages = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);
const { kinds, nameOf: displayName } = scenicPackage;
const { t, localizedError, describeError } = scenicLanguage;
const annotationOrder = Object.keys(kinds);
const view = { scale: 1, fit: 1, x: 0, y: 0 };
let map;
let features = [];
let active;
let draft;
let mode = 'select';
let pan;
let cursor;
let sequence = 0;
let isImporting = false;
let isExporting = false;
let referenceImports = 0;
let scaleReference = null;
let previewWater = true;
let projectNameSet = false;
let lastStatus = { key: 'initialStatus' };

function status(key, values = {}, error = false) {
  lastStatus = { key, values, error };
  renderStatus();
}

function renderStatus() {
  const output = element('status');
  output.textContent = t(lastStatus.key, lastStatus.values);
  output.dataset.error = String(Boolean(lastStatus.error));
}

function countLabel(key, count) {
  return t(key, { count, plural: count === 1 ? '' : 's', ending: count === 1 ? 'ex' : 'ices' });
}

function setKindOptions(target, permits = () => true) {
  target.replaceChildren();
  for (const group of ['terrain', 'landmark']) {
    const options = document.createElement('optgroup');
    options.label = t('group.' + group);
    for (const [value, spec] of Object.entries(kinds)) {
      if (spec.group === group && permits(spec)) options.append(new Option(t('kind.' + value), value));
    }
    if (options.children.length) target.append(options);
  }
}

function isLine(feature) {
  return kinds[feature.kind].shape === 'line';
}

function drawingOrder() {
  return features.slice().sort((a, b) => annotationOrder.indexOf(a.kind) - annotationOrder.indexOf(b.kind));
}

function formatImage(file) {
  const extension = supportedImages.get(file.type);
  if (!extension) throw localizedError('invalidImageType');
  return extension;
}

async function readImage(file) {
  const extension = formatImage(file);
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { file, extension, url, image };
  } catch {
    URL.revokeObjectURL(url);
    throw localizedError('invalidImage', { name: file.name });
  }
}

function releaseFeature(feature) {
  for (const reference of feature.references) URL.revokeObjectURL(reference.url);
}

function updateActions() {
  const blocked = !map || Boolean(draft) || isImporting;
  const bridge = active?.kind === 'bridge';
  element('draw-kind').disabled = blocked;
  element('add-feature').disabled = blocked;
  element('add-feature').textContent = t(kinds[element('draw-kind').value]?.shape === 'line' ? 'drawCenterline' : 'drawOutline');
  element('export-zip').disabled = !map || !features.length || Boolean(draft) || isExporting
    || isImporting || referenceImports > 0;
  element('pick-map').disabled = isImporting;
  element('pick-map-empty').disabled = isImporting;
  element('open-zip').disabled = isImporting;
  element('map-empty').hidden = Boolean(map);
  element('map-settings').hidden = !map;
  element('draw-tools').hidden = !draft;
  element('scale-distance-field').hidden = draft?.purpose !== 'scale';
  element('select-mode').textContent = t(draft ? 'resumeDrawing' : 'select');
  element('select-mode').setAttribute('aria-pressed', String(mode !== 'pan'));
  element('pan-mode').setAttribute('aria-pressed', String(mode === 'pan'));
  element('toggle-water').hidden = !features.some(feature => feature.kind === 'water');
  element('toggle-water').setAttribute('aria-pressed', String(previewWater));
  for (const id of ['select-mode', 'pan-mode', 'zoom-out', 'zoom-in', 'fit-map']) {
    element(id).disabled = !map;
  }
  element('vertex-count').textContent = countLabel('vertexCount', draft?.points.length ?? 0);
  element('undo-point').disabled = !draft?.points.length;
  const enoughPoints = draft?.points.length >= (draft?.shape === 'line' ? 2 : 3);
  const scaleInput = element('scale-distance');
  element('finish-draw').disabled = !enoughPoints
    || (draft?.purpose === 'scale' && (!scaleInput.checkValidity() || !(scaleInput.valueAsNumber > 0)));
  const finishLabel = draft?.purpose === 'scale' ? 'saveScale'
    : draft?.purpose === 'axis' ? 'saveAxis' : draft?.shape === 'line' ? 'finishLine' : 'finishOutline';
  element('finish-draw').textContent = t(finishLabel);
  element('redraw-feature').disabled = blocked;
  element('remove-feature').disabled = blocked;
  element('feature-kind').disabled = blocked;
  element('calibrate-scale').disabled = blocked;
  element('draw-axis').disabled = blocked || !bridge;
  element('clear-axis').disabled = blocked;
  element('clear-axis').hidden = !active?.axis;
  stage.dataset.mode = mode;
}

function renderFeatureList() {
  const list = element('feature-list');
  list.replaceChildren();
  element('feature-count').textContent = countLabel('featureCount', features.length);
  element('feature-empty').hidden = features.length > 0;
  for (const feature of features) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const name = document.createElement('strong');
    const metadata = document.createElement('span');
    button.type = 'button';
    button.disabled = Boolean(draft);
    button.setAttribute('aria-pressed', String(feature === active));
    name.textContent = displayName(feature);
    const spec = kinds[feature.kind];
    button.style.setProperty('--feature-color', spec.color);
    const label = t(feature.kind === 'water' && feature.surface?.kind === 'river' ? 'river' : 'kind.' + feature.kind);
    metadata.textContent = [label, countLabel('referenceCount', feature.references.length)].join(' · ');
    button.addEventListener('click', () => selectFeature(feature));
    button.append(name, metadata);
    item.append(button);
    list.append(item);
  }
}

function renderPhotos() {
  const root = element('references');
  root.replaceChildren();
  element('reference-empty').hidden = Boolean(active?.references.length);
  if (!active) return;
  const feature = active;
  for (const reference of feature.references) {
    const row = element('reference-template').content.cloneNode(true);
    scenicLanguage.apply(row);
    const thumbnail = row.querySelector('img');
    const angle = row.querySelector('.reference-view');
    const note = row.querySelector('.reference-note');
    thumbnail.src = reference.url;
    row.querySelector('.reference-name').textContent = reference.file.name;
    angle.value = reference.view;
    note.value = reference.note;
    angle.addEventListener('change', () => { reference.view = angle.value; });
    note.addEventListener('input', () => { reference.note = note.value; });
    row.querySelector('.remove-reference').addEventListener('click', () => {
      feature.references = feature.references.filter(item => item !== reference);
      URL.revokeObjectURL(reference.url);
      renderPhotos();
      renderFeatureList();
      status('photoRemoved');
    });
    root.append(row);
  }
}

function selectFeature(feature) {
  active = feature;
  element('feature-editor').hidden = !active;
  element('details-empty').hidden = Boolean(active);
  element('active-feature').textContent = active?.id ?? '';
  if (active) {
    const spec = kinds[active.kind];
    element('feature-name').value = active.name;
    setKindOptions(element('feature-kind'), option => option.shape === spec.shape);
    element('feature-kind').value = active.kind;
    element('feature-notes').value = active.notes;
    element('feature-width').value = active.widthPixels ?? '';
    element('feature-height').value = active.heightMeters ?? '';
    element('bridge-profile').value = active.profile ?? '';
    element('width-field').hidden = !isLine(active) && active.kind !== 'bridge';
    element('height-field').hidden = spec.group !== 'landmark';
    element('bridge-fields').hidden = active.kind !== 'bridge';
    updateFeatureLabels();
  }
  element('water-kind-field').hidden = active?.kind !== 'water';
  if (active?.kind === 'water') element('water-kind').value = active.surface?.kind ?? 'lake';
  updateActions();
  renderFeatureList();
  renderPhotos();
  redraw();
}

function updateFeatureLabels() {
  if (!active) return;
  element('axis-summary').textContent = active.axis
    ? t('markedAxis', { px: pointDistance(...active.axis).toFixed(1) })
    : t('axisHint');
  element('redraw-feature').textContent = t(isLine(active) ? 'redrawCenterline' : 'redrawOutline');
}

function updateScaleSummary() {
  element('scale-summary').textContent = scaleReference
    ? t('scaleSummary', { px: pointDistance(...scaleReference.points).toFixed(1), meters: scaleReference.distanceMeters })
    : '';
}

function installProject(next, data = {}) {
  if (map) URL.revokeObjectURL(map.url);
  for (const feature of features) releaseFeature(feature);
  map = next;
  features = data.records ?? [];
  sequence = Math.max(0, ...features.map(feature => Number(feature.id.match(/^(?:poi|layer)-(\d+)$/)?.[1]) || 0));
  draft = undefined;
  pan = undefined;
  mode = 'select';
  scaleReference = data.scaleReference ?? null;
  if (data.project) {
    projectNameSet = true;
    element('project-name').value = data.project;
  }
  if (data.scenicAreaName !== undefined) element('scenic-area-name').value = data.scenicAreaName;
  element('map-source').value = data.source ?? '';
  element('map-scale').value = data.scale ?? '';
  element('map-north').value = data.north ?? '';
  element('map-info').textContent = map.file.name + ' · ' + map.image.naturalWidth + ' × ' + map.image.naturalHeight + ' px';
  updateScaleSummary();
  selectFeature(undefined);
  fitMap();
}

async function importMap(file) {
  if ((features.length || draft) && !window.confirm(t('replaceMap'))) return;
  isImporting = true;
  updateActions();
  try {
    installProject(await readImage(file));
    status('basemapImported');
  } catch (error) {
    status('operationError', { detail: () => describeError(error) }, true);
  } finally {
    isImporting = false;
    updateActions();
  }
}

async function importBundle(file) {
  if ((features.length || draft) && !window.confirm(t('replacePackage'))) return;
  isImporting = true;
  updateActions();
  status('importingPackage');
  const urls = [];
  try {
    const data = await scenicPackage.openArchive(file);
    const next = await readImage(data.file);
    urls.push(next.url);
    if (next.image.naturalWidth !== data.width || next.image.naturalHeight !== data.height) {
      throw localizedError('mismatchedMapSize');
    }
    for (const feature of data.records) {
      for (const reference of feature.references) {
        reference.extension = formatImage(reference.file);
        reference.url = URL.createObjectURL(reference.file);
        urls.push(reference.url);
      }
    }
    installProject(next, data);
    const count = features.length;
    status('packageOpened', { features: () => countLabel('featureCount', count) });
  } catch (error) {
    for (const url of urls) URL.revokeObjectURL(url);
    status('operationError', { detail: () => describeError(error) }, true);
  } finally {
    isImporting = false;
    updateActions();
  }
}

async function importReferences(files) {
  const feature = active;
  if (!feature) return;
  referenceImports += 1;
  updateActions();
  let added = 0;
  const failed = [];
  try {
    for (const file of files) {
      try {
        const { file: original, extension, url } = await readImage(file);
        if (!features.includes(feature)) {
          URL.revokeObjectURL(url);
          return;
        }
        feature.references.push({ file: original, extension, url, view: 'unknown', note: '' });
        added += 1;
      } catch {
        failed.push(file.name);
      }
    }
    if (feature === active) renderPhotos();
    renderFeatureList();
    const photos = () => countLabel('referenceCount', added);
    if (failed.length) status('photosPartial', { photos, files: () => failed.join(scenicLanguage.current === 'en' ? ', ' : '、') }, true);
    else status('photosAdded', { photos, name: () => displayName(feature) });
  } finally {
    referenceImports -= 1;
    updateActions();
  }
}

function paintOutline(target, points, { closed, selected, name, color, vertices, dashed, width, fill = true } = {}) {
  if (!points.length) return;
  target.save();
  target.beginPath();
  target.moveTo(points[0][0], points[0][1]);
  for (const point of points.slice(1)) target.lineTo(point[0], point[1]);
  if (closed) {
    target.closePath();
    if (fill) {
      target.fillStyle = color + (selected ? '65' : '48');
      target.fill();
    }
  }
  if (dashed) target.setLineDash([5, 4]);
  target.lineWidth = width ?? (selected ? 3.5 : 2);
  target.strokeStyle = color;
  target.stroke();
  if (name) {
    const [x, y] = points[0];
    target.font = '600 13px sans-serif';
    target.textBaseline = 'bottom';
    const width = target.measureText(name).width + 10;
    target.fillStyle = '#162a23ef';
    target.fillRect(x, y - 24, width, 20);
    target.fillStyle = '#fafff8';
    target.fillText(name, x + 5, y - 7);
  }
  if (vertices) {
    target.fillStyle = color;
    for (const [index, [x, y]] of points.entries()) {
      target.beginPath();
      target.arc(x, y, index === 0 ? 5.5 : 3.5, 0, Math.PI * 2);
      target.fill();
    }
  }
  target.restore();
}

function paintFeature(target, feature, projectPoint, name, selected, fill = true) {
  const color = kinds[feature.kind].color;
  paintOutline(target, feature.points.map(projectPoint), { closed: !isLine(feature), selected, name, color, fill });
  if (feature.kind === 'bridge' && feature.axis) {
    paintOutline(target, feature.axis.map(projectPoint), { color: '#fff0a9', dashed: true, vertices: true, width: 2.5 });
  }
}

function screenPoint([x, y]) {
  return [x * view.scale + view.x, y * view.scale + view.y];
}

function mapPoint([x, y]) {
  return [(x - view.x) / view.scale, (y - view.y) / view.scale];
}

function redraw() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  for (const layer of [baseCanvas, canvas]) {
    if (layer.width !== Math.round(width * ratio) || layer.height !== Math.round(height * ratio)) {
      layer.width = Math.round(width * ratio);
      layer.height = Math.round(height * ratio);
    }
  }
  baseContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  baseContext.clearRect(0, 0, width, height);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const figures = drawingOrder().filter(feature => !(draft?.purpose === 'shape' && draft.feature === feature));
  const waters = previewWater ? figures.filter(feature => feature.kind === 'water').map(feature => ({
    points: feature.points, kind: feature.surface?.kind ?? 'lake',
  })) : [];
  const islands = waters.length ? figures.filter(feature => feature.kind === 'terrain-island')
    .map(feature => feature.points) : [];
  const hasWaterPreview = waterPreview.update({
    width, height, ratio, waters, islands, x: view.x, y: view.y, scale: view.scale,
    mapWidth: map?.image.naturalWidth, mapHeight: map?.image.naturalHeight,
  });
  if (!map) return;
  baseContext.drawImage(map.image, view.x, view.y,
    map.image.naturalWidth * view.scale, map.image.naturalHeight * view.scale);
  for (const feature of figures) {
    paintFeature(context, feature, screenPoint, displayName(feature), feature === active,
      feature.kind !== 'water' || !hasWaterPreview);
  }
  if (scaleReference) paintOutline(context, scaleReference.points.map(screenPoint), {
    color: '#fdf9c3', dashed: true, vertices: true, width: 2,
  });
  if (draft) {
    const points = draft.points.map(screenPoint);
    const color = draft.purpose === 'shape' ? kinds[draft.kind].color : '#fff0a9';
    paintOutline(context, points, { color, selected: true, vertices: true });
    if (cursor && points.length && mode === 'draw' && (draft.purpose === 'shape' || points.length < 2)) {
      context.save();
      context.setLineDash([5, 5]);
      context.strokeStyle = color;
      context.beginPath();
      context.moveTo(...points.at(-1));
      context.lineTo(...cursor);
      context.stroke();
      context.restore();
    }
  }
  element('zoom-info').textContent = Math.round(view.scale / view.fit * 100) + '%';
}

function fitMap() {
  if (!map) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  view.fit = Math.min((width - 22) / map.image.naturalWidth, (height - 22) / map.image.naturalHeight);
  view.scale = view.fit;
  view.x = (width - map.image.naturalWidth * view.scale) / 2;
  view.y = (height - map.image.naturalHeight * view.scale) / 2;
  redraw();
}

function zoomMap(factor, center = [canvas.clientWidth / 2, canvas.clientHeight / 2]) {
  if (!map) return;
  const [x, y] = mapPoint(center);
  view.scale = Math.max(view.fit * 0.38, Math.min(view.fit * 32, view.scale * factor));
  view.x = center[0] - x * view.scale;
  view.y = center[1] - y * view.scale;
  redraw();
}

function localPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return [event.clientX - bounds.left, event.clientY - bounds.top];
}

function containsPoint(points, [x, y]) {
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const [a, b] = points[index];
    const [c, d] = points[previous];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
  }
  return inside;
}

function pointDistance([a, b], [c, d]) {
  return Math.hypot(a - c, b - d);
}

function nearLine(points, [x, y]) {
  return points.slice(1).some(([bx, by], index) => {
    const [ax, ay] = points[index];
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) * view.scale <= 9;
  });
}

function beginDrawing(feature, purpose = 'shape') {
  if (!map || draft || isImporting) return;
  const kind = feature?.kind ?? element('draw-kind').value;
  draft = { feature, purpose, kind, shape: purpose === 'shape' ? kinds[kind].shape : 'line', points: [] };
  if (purpose === 'scale') element('scale-distance').value = '';
  mode = 'draw';
  renderFeatureList();
  updateActions();
  redraw();
  if (purpose === 'axis') status('drawAxisHint');
  else if (purpose === 'scale') status('drawScaleHint');
  else status(draft.shape === 'line' ? 'drawLineHint' : 'drawPolygonHint', { kind: () => t('kind.' + kind).toLowerCase() });
}

function endDrawing() {
  draft = undefined;
  mode = 'select';
  updateActions();
  renderFeatureList();
  redraw();
}

function validPolygon(points) {
  const orientation = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const rangesOverlap = (a, b, c, d) => Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d));
  let doubleArea = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = (i + 1) % points.length;
    const a = points[i];
    const b = points[next];
    doubleArea += a[0] * b[1] - b[0] * a[1];
    for (let j = i + 2; j < points.length; j += 1) {
      const end = (j + 1) % points.length;
      if (end === i) continue;
      const c = points[j];
      const d = points[end];
      const crossing = rangesOverlap(a[0], b[0], c[0], d[0]) && rangesOverlap(a[1], b[1], c[1], d[1])
        && orientation(a, b, c) * orientation(a, b, d) <= 0
        && orientation(c, d, a) * orientation(c, d, b) <= 0;
      if (crossing) return false;
    }
  }
  return Math.abs(doubleArea) > 1;
}

function finishDrawing() {
  if (!draft || element('finish-draw').disabled) return;
  const { purpose, points, shape, kind } = draft;
  if (shape === 'polygon' && !validPolygon(points)) {
    status('invalidPolygon', {}, true);
    return;
  }
  if (purpose === 'scale') {
    const distanceMeters = element('scale-distance').valueAsNumber;
    element('map-scale').value = (distanceMeters / pointDistance(...points)).toPrecision(10);
    scaleReference = { points, distanceMeters };
    updateScaleSummary();
    endDrawing();
    status('scaleSaved');
    return;
  }
  if (purpose === 'axis') {
    const bridge = draft.feature;
    bridge.axis = points;
    endDrawing();
    selectFeature(bridge);
    status('bridgeAxisSaved');
    return;
  }
  let feature = draft.feature;
  if (feature) {
    feature.points = points;
  } else {
    sequence += 1;
    feature = {
      id: (kinds[kind].group === 'terrain' ? 'layer-' : 'poi-') + String(sequence).padStart(3, '0'),
      name: t('kind.' + kind) + ' ' + sequence,
      kind,
      notes: '',
      points,
      axis: null,
      profile: null,
      surface: kind === 'water' ? scenicWaterSurface.automatic() : null,
      widthPixels: null,
      heightMeters: null,
      references: [],
    };
    features.push(feature);
  }
  endDrawing();
  selectFeature(feature);
  element('feature-name').focus({ preventScroll: true });
  element('feature-name').select();
  status(shape === 'line' ? 'lineSaved' : 'outlineSaved');
}

function addVertex(point) {
  if (draft.purpose !== 'shape' && draft.points.length === 2) return;
  const coords = mapPoint(point);
  if (coords[0] < 0 || coords[1] < 0 || coords[0] > map.image.naturalWidth || coords[1] > map.image.naturalHeight) return;
  const first = draft.points[0];
  const previous = draft.points.at(-1);
  const distance = vertex => pointDistance(screenPoint(vertex), point);
  if (draft.shape === 'polygon' && draft.points.length >= 3 && distance(first) < 8) {
    finishDrawing();
    return;
  }
  if (previous && distance(previous) < 3) return;
  draft.points.push(coords);
  updateActions();
  redraw();
  if (draft.purpose === 'scale' && draft.points.length === 2) element('scale-distance').focus({ preventScroll: true });
}

function scaleFields() {
  const scale = element('map-scale');
  const north = element('map-north');
  if (!scale.checkValidity() || (scale.value !== '' && scale.valueAsNumber <= 0)) {
    throw localizedError('invalidScale');
  }
  if (!north.checkValidity()) throw localizedError('invalidNorth');
  return {
    source: element('map-source').value.trim(),
    metersPerPixel: scale.value === '' ? null : scale.valueAsNumber,
    northDegreesClockwiseFromImageUp: north.value === '' ? null : north.valueAsNumber,
    scaleReference,
  };
}

function pngBlob(target) {
  return new Promise((resolve, reject) => {
    target.toBlob(blob => blob ? resolve(blob) : reject(localizedError('overviewFailed')), 'image/png');
  });
}

function makeOverview() {
  const width = map.image.naturalWidth;
  const height = map.image.naturalHeight;
  const scale = Math.min(1, 2200 / Math.max(width, height));
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(width * scale));
  output.height = Math.max(1, Math.round(height * scale));
  const target = output.getContext('2d');
  target.drawImage(map.image, 0, 0, output.width, output.height);
  const projectPoint = ([x, y]) => [x * output.width / width, y * output.height / height];
  for (const feature of drawingOrder()) {
    paintFeature(target, feature, projectPoint, feature.id + ' · ' + displayName(feature), false);
  }
  return pngBlob(output);
}

async function exportBundle() {
  if (element('export-zip').disabled) return;
  isExporting = true;
  updateActions();
  status('exporting');
  const locale = scenicLanguage.current;
  try {
    const files = new Map();
    const { manifest, references } = scenicPackage.makeManifest({
      project: element('project-name').value.trim() || t('untitledProject', {}, locale),
      scenicAreaName: element('scenic-area-name').value,
      map, features, basemap: scaleFields(),
    }, files);
    const overview = makeOverview();
    const encoder = new TextEncoder();
    const entries = {
      'scene.json': encoder.encode(JSON.stringify(manifest, null, 2) + '\n'),
      'AI_README.md': encoder.encode(scenicPackage.aiInstructions(manifest, references, locale)),
    };
    files.set('map-annotated.png', await overview);
    for (const [path, blob] of files) entries[path] = new Uint8Array(await blob.arrayBuffer());
    const bytes = await new Promise((resolve, reject) => {
      fflate.zip(entries, { level: 0 }, (error, result) => error ? reject(error) : resolve(result));
    });
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    const slug = manifest.project.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'scenic';
    link.href = url;
    link.download = slug + '-' + t('exportSuffix', {}, locale) + '.zip';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    const missing = manifest.features.filter(feature => !feature.references.length).length;
    status('exportComplete', {
      layers: () => countLabel('layerCount', manifest.layers.length),
      landmarks: () => countLabel('landmarkCount', manifest.features.length),
      photos: () => countLabel('referenceCount', references.length),
      details: () => (manifest.scenicArea ? t('elevationIncluded') : '')
        + (missing ? t('missingPhotosIncluded', { landmarks: countLabel('landmarkCount', missing) }) : ''),
    });
  } catch (error) {
    status('exportError', { detail: () => describeError(error) }, true);
  } finally {
    isExporting = false;
    updateActions();
  }
}

for (const id of ['pick-map', 'pick-map-empty']) {
  element(id).addEventListener('click', () => element('map-file').click());
}
element('map-file').addEventListener('change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file && !isImporting) void importMap(file);
});
element('open-zip').addEventListener('click', () => element('zip-file').click());
element('zip-file').addEventListener('change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file && !isImporting) void importBundle(file);
});
element('pick-reference').addEventListener('click', () => element('reference-file').click());
element('reference-file').addEventListener('change', event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (files.length) void importReferences(files);
});

element('add-feature').addEventListener('click', () => beginDrawing());
element('draw-kind').addEventListener('change', updateActions);
element('redraw-feature').addEventListener('click', () => beginDrawing(active));
element('remove-feature').addEventListener('click', () => {
  if (!active || !window.confirm(t('deleteConfirm', { name: displayName(active) }))) return;
  releaseFeature(active);
  features = features.filter(feature => feature !== active);
  selectFeature(undefined);
  updateActions();
  status('removedFeature');
});
element('feature-name').addEventListener('input', event => {
  if (!active) return;
  active.name = event.target.value;
  renderFeatureList();
  redraw();
});
element('feature-kind').addEventListener('change', event => {
  if (!active) return;
  active.kind = event.target.value;
  selectFeature(active);
});
element('feature-notes').addEventListener('input', event => {
  if (active) active.notes = event.target.value;
});
element('toggle-water').addEventListener('click', () => {
  previewWater = !previewWater;
  updateActions();
  redraw();
});
element('water-kind').addEventListener('change', event => {
  if (active?.kind !== 'water') return;
  active.surface = scenicWaterSurface.automatic({ kind: event.target.value });
  renderFeatureList();
  redraw();
});
for (const [id, property] of [['feature-width', 'widthPixels'], ['feature-height', 'heightMeters']]) {
  const input = element(id);
  const saveDimension = () => {
    if (!active) return;
    active[property] = input.valueAsNumber > 0 ? input.valueAsNumber : null;
  };
  input.addEventListener('input', saveDimension);
  input.addEventListener('change', () => {
    saveDimension();
    if (input.value !== '' && !(input.valueAsNumber > 0)) {
      input.value = '';
      status('invalidDimension', {}, true);
    }
  });
}
element('bridge-profile').addEventListener('change', event => {
  if (active?.kind === 'bridge') active.profile = event.target.value || null;
});
element('draw-axis').addEventListener('click', () => {
  if (active?.kind === 'bridge') beginDrawing(active, 'axis');
});
element('clear-axis').addEventListener('click', () => {
  if (!active) return;
  active.axis = null;
  selectFeature(active);
  status('clearedAxis');
});
element('calibrate-scale').addEventListener('click', () => beginDrawing(undefined, 'scale'));
element('scale-distance').addEventListener('input', updateActions);
element('map-scale').addEventListener('input', () => {
  scaleReference = null;
  updateScaleSummary();
  redraw();
});

element('select-mode').addEventListener('click', () => {
  mode = draft ? 'draw' : 'select';
  updateActions();
  redraw();
});
element('pan-mode').addEventListener('click', () => {
  mode = 'pan';
  updateActions();
  redraw();
});
element('zoom-in').addEventListener('click', () => zoomMap(1.28));
element('zoom-out').addEventListener('click', () => zoomMap(1 / 1.28));
element('fit-map').addEventListener('click', fitMap);
element('undo-point').addEventListener('click', () => {
  if (!draft) return;
  draft.points.pop();
  updateActions();
  redraw();
});
element('cancel-draw').addEventListener('click', () => {
  endDrawing();
  status('drawingCanceled');
});
element('finish-draw').addEventListener('click', finishDrawing);
element('export-zip').addEventListener('click', () => void exportBundle());

canvas.addEventListener('pointerdown', event => {
  if (!map || isImporting || event.button !== 0 || !event.isPrimary) return;
  const point = localPoint(event);
  if (mode === 'pan') {
    pan = { pointer: event.pointerId, x: point[0] - view.x, y: point[1] - view.y };
    canvas.setPointerCapture(event.pointerId);
  } else if (draft) {
    addVertex(point);
  } else {
    const location = mapPoint(point);
    const feature = drawingOrder().findLast(item =>
      isLine(item) ? nearLine(item.points, location) : containsPoint(item.points, location));
    if (feature) selectFeature(feature);
  }
});
canvas.addEventListener('pointermove', event => {
  if (!map) return;
  cursor = localPoint(event);
  if (pan?.pointer === event.pointerId) {
    view.x = cursor[0] - pan.x;
    view.y = cursor[1] - pan.y;
  }
  if (pan || draft) redraw();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(name, event => {
    if (pan?.pointer === event.pointerId) pan = undefined;
  });
}
canvas.addEventListener('pointerleave', () => {
  cursor = undefined;
  if (draft) redraw();
});
canvas.addEventListener('wheel', event => {
  if (!map) return;
  event.preventDefault();
  zoomMap(Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * .004), localPoint(event));
}, { passive: false });
document.addEventListener('keydown', event => {
  if (!draft || event.target.matches('input, select, textarea, button')) return;
  if (event.key === 'Escape') element('cancel-draw').click();
  if (event.key === 'Enter') finishDrawing();
});

function applyLanguage() {
  const locale = scenicLanguage.current;
  document.documentElement.lang = locale;
  document.title = t('title');
  const toggle = element('language-switch');
  toggle.lang = locale === 'en' ? 'zh-Hans' : 'en';
  toggle.textContent = locale === 'en' ? '简体中文' : 'English';
  scenicLanguage.apply(document);
  if (!projectNameSet) element('project-name').value = t('defaultProject');
  const drawKind = element('draw-kind');
  const kind = drawKind.value || 'building';
  setKindOptions(drawKind);
  drawKind.value = kind;
  if (active) {
    const featureKind = element('feature-kind');
    setKindOptions(featureKind, option => option.shape === kinds[active.kind].shape);
    featureKind.value = active.kind;
    updateFeatureLabels();
  }
  updateScaleSummary();
  if (!map) element('map-info').textContent = t('noBasemap');
  updateActions();
  renderFeatureList();
  renderStatus();
  redraw();
}

element('project-name').addEventListener('input', () => { projectNameSet = true; });
element('language-switch').addEventListener('click', () => {
  scenicLanguage.toggle();
  applyLanguage();
});
new ResizeObserver(redraw).observe(canvas);
applyLanguage();

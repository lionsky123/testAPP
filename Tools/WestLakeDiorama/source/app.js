import { basemap, bridge, mapLabels } from './scene-data.js';
import { createDiorama } from './diorama.js';

const element = id => document.getElementById(id);
const source = element('basemap');
const sourceOutline = element('source-outline');
const modelMarker = element('scene-marker');
const sourceMarker = element('source-marker');
const status = element('view-status');
const viewButtons = {
  overview: element('view-overview'),
  top: element('view-top'),
  source: element('view-source'),
};
let diorama;
let activeView = 'overview';

source.width = basemap.width;
source.height = basemap.height;
source.src = basemap.sourceImage;
sourceOutline.width = basemap.width;
sourceOutline.height = basemap.height;
sourceMarker.style.left = 100 * bridge.center[0] / basemap.width + '%';
sourceMarker.style.top = 100 * bridge.center[1] / basemap.height + '%';
element('bridge-photo').src = bridge.referenceImage;

const trace = sourceOutline.getContext('2d');
trace.beginPath();
trace.moveTo(...bridge.footprint[0]);
for (const point of bridge.footprint.slice(1)) trace.lineTo(...point);
trace.closePath();
trace.lineWidth = 2.6;
trace.strokeStyle = '#235c47';
trace.fillStyle = '#e7bd667a';
trace.fill();
trace.stroke();

const labelLayer = element('map-labels');
const labels = mapLabels.map(item => {
  const label = document.createElement('span');
  label.textContent = item.name;
  label.hidden = true;
  labelLayer.append(label);
  return label;
});

function placeLabel(label, point) {
  label.hidden = !point;
  if (point) {
    label.style.left = point[0] + 'px';
    label.style.top = point[1] + 'px';
  }
}

function changeView(view) {
  if (view !== 'source' && !diorama) return;
  activeView = view;
  const sourceView = view === 'source';
  element('scene-stage').hidden = sourceView;
  element('source-stage').hidden = !sourceView;
  for (const [name, button] of Object.entries(viewButtons)) {
    button.setAttribute('aria-pressed', String(view === name));
  }
  diorama?.setVisible(!sourceView);
  if (sourceView) {
    status.textContent = '原始底图 · 轮廓为资料包中的断桥圈选范围';
  } else {
    diorama.setView(view);
    status.textContent = view === 'top' ? '俯视沙盘 · 与原始底图采用同一平面坐标' : '从资料包底图构建的相对比例沙盘';
  }
}

function focusBridge() {
  if (!diorama) {
    const dialog = element('photo-dialog');
    element('photo-full').src = bridge.referenceImage;
    if (!dialog.open) dialog.showModal();
    return;
  }
  changeView('overview');
  diorama.setView('bridge');
  status.textContent = '断桥近景 · 桥拱与桥面依据参考照片示意';
}

for (const [view, button] of Object.entries(viewButtons)) button.addEventListener('click', () => changeView(view));
for (const trigger of [modelMarker, sourceMarker, element('focus-bridge')]) trigger.addEventListener('click', focusBridge);
element('zoom-in').addEventListener('click', () => diorama?.zoom(0.82));
element('zoom-out').addEventListener('click', () => diorama?.zoom(1.22));
element('reset-view').addEventListener('click', () => changeView(activeView));
element('open-photo').addEventListener('click', () => {
  element('photo-full').src = bridge.referenceImage;
  element('photo-dialog').showModal();
});

try {
  diorama = createDiorama(element('model'), {
    positionMarkers(marker, positions) {
      placeLabel(modelMarker, marker);
      for (const [index, label] of labels.entries()) placeLabel(label, positions[index]);
    },
    onSelect: focusBridge,
  });
} catch (error) {
  console.warn('无法初始化三维画布', error);
  changeView('source');
  viewButtons.overview.disabled = true;
  viewButtons.top.disabled = true;
  element('focus-bridge').textContent = '查看照片';
  status.textContent = '浏览器无法启动三维渲染，当前显示原始底图。';
}

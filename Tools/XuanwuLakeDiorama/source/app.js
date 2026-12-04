import { createViewer } from './model.js';
import basemapImage from './basemap.webp';
import pavilionPhoto from './pavilion.webp';

const element = id => document.getElementById(id);
const sites = {
  pavilion: {
    name: ['古阅武台', 'Ancient Parade Platform'],
    kind: ['南岸 · 亭台', 'South shore · Pavilion'],
    description: [
      '古阅武台位于玄武湖南岸、覆舟山下。根据资料包的实景照片，沙盘以木柱、曲面瓦顶和石台重建亭台形态。',
      'The Ancient Parade Platform stands on the south shore below Fuzhou Hill. The supplied photograph guided the model’s timber columns, curved tiled roof and stone terrace.',
    ],
  },
  liang: {
    name: ['梁洲', 'Liangzhou'],
    kind: ['湖中五洲', 'Island'],
    description: [
      '梁洲位于湖区北部，东侧经桥与翠洲相连。洲上有明后湖黄册库遗址展馆和览胜楼。',
      'Liangzhou sits in the northern part of the lake and is connected to Cuizhou by a bridge to the east. The Huangce Archive site museum and Lansheng Tower are on the island.',
    ],
  },
  cui: {
    name: ['翠洲', 'Cuizhou'],
    kind: ['湖中五洲', 'Island'],
    description: [
      '翠洲位于梁洲东侧。沿岛上的步道与桥梁，可以看出北部洲屿与东岸的连接关系。',
      'Cuizhou lies east of Liangzhou. Its paths and bridges connect the northern islands with the eastern shore.',
    ],
  },
  huan: {
    name: ['环洲', 'Huanzhou'],
    kind: ['湖中五洲', 'Island'],
    description: [
      '环洲呈弯曲的半环形，环抱樱洲。由西岸玄武门进入湖区，可以先到环洲。',
      'Huanzhou curves around Yingzhou. Visitors entering at Xuanwu Gate on the west shore reach Huanzhou first.',
    ],
  },
  ying: {
    name: ['樱洲', 'Yingzhou'],
    kind: ['湖中五洲', 'Island'],
    description: [
      '樱洲位于环洲的弯抱之中，因过去洲上樱桃树多而得名。俯视可看清两洲之间的狭长水道。',
      'Yingzhou is sheltered by the curve of Huanzhou and takes its name from historic cherry plantings. The top view shows the narrow waterway between the two islands.',
    ],
  },
  ling: {
    name: ['菱洲', 'Lingzhou'],
    kind: ['湖中五洲', 'Island'],
    description: [
      '菱洲位于五洲的东南侧，与南岸之间有堤道相连。名称源于洲边旧时出产的菱角。',
      'Lingzhou is the southeastern island, linked to the south shore by a causeway. Its name refers to the water chestnuts once grown nearby.',
    ],
  },
};
const labels = {
  location: ['江苏 · 南京', 'Nanjing, Jiangsu'],
  heading: ['玄武湖', 'Xuanwu Lake'],
  'map-title': ['玄武湖三维沙盘', 'Xuanwu Lake Diorama'],
  'map-subtitle': ['湖岸、五洲与古阅武台', 'Shorelines, five islands and the Ancient Parade Platform'],
  help: ['拖动旋转 · 滚轮或双指缩放 · 点选标注查看景点', 'Drag to orbit · Scroll or pinch to zoom · Select a marker to explore'],
  'terrain-caption': ['Copernicus GLO-30 地表高程', 'Copernicus GLO-30 surface elevations'],
  'photo-tag': ['资料包实景照片', 'Reference photograph'],
  focus: ['在沙盘中定位', 'Locate in Diorama'],
  'list-title': ['景点与岛屿', 'Landmarks and Islands'],
  'source-title': ['数据来源与比例说明', 'Data Sources and Scale'],
  alignment: [
    '古阅武台依据资料包标注近似定位于南岸，建筑尺寸按照片估计并为沙盘展示做了适当放大。底图模式将原图旋转至上北。沙盘用于景区展示。',
    'The package annotation places the pavilion approximately on the south shore. Dimensions were estimated from the photo and enlarged for legibility. The supplied map is rotated to north-up. The diorama is for interpretation.',
  ],
  'close-photo': ['关闭', 'Close'],
};
const viewNames = {
  scene: ['三维沙盘', '3D Diorama'],
  top: ['俯视', 'Top View'],
  map: ['原始底图', 'Source Map'],
};
const aria = {
  model: ['可旋转和缩放的玄武湖三维模型', 'Rotatable, zoomable 3D model of Xuanwu Lake'],
  'view-controls': ['地图视图', 'Map views'],
  'zoom-controls': ['沙盘操作', 'Diorama controls'],
  'zoom-in': ['放大', 'Zoom in'],
  'zoom-out': ['缩小', 'Zoom out'],
  reset: ['复位视角', 'Reset view'],
  'open-photo': ['放大古阅武台实景照片', 'Enlarge the Ancient Parade Platform reference photo'],
};
const mapHelp = ['资料包原始底图 · 已旋转至上北', 'Map from the source package · North up'];
const unavailable = ['当前浏览器无法启动 WebGL，已打开资料包底图。', 'WebGL is unavailable. The source map is displayed.'];
const markerButtons = new Map();
const listButtons = new Map();
let language = 'zh-Hans';
try {
  if (localStorage.getItem('xuanwuDioramaLanguage') === 'en') language = 'en';
} catch {}
const localized = pair => pair[language === 'en' ? 1 : 0];

let viewer;
let selected = 'pavilion';
let view = 'scene';
let focused = false;

const base = element('basemap');
const photo = element('site-photo');
const large = element('large-photo');
photo.src = pavilionPhoto;
base.src = basemapImage;

function addSource(id, pair, link, name) {
  const a = document.createElement('a');
  a.href = link;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = localized(name);
  element(id).replaceChildren(localized(pair) + ' ', a);
}

function renderLanguage() {
  document.documentElement.lang = language;
  document.title = localized(labels['map-title']);
  for (const [id, label] of Object.entries(labels)) element(id).textContent = localized(label);
  for (const [id, label] of Object.entries(aria)) element(id).setAttribute('aria-label', localized(label));
  for (const button of element('view-controls').querySelectorAll('[data-view]')) {
    button.textContent = localized(viewNames[button.dataset.view]);
  }
  element('language').textContent = language === 'en' ? '简体中文' : 'English';
  element('language').lang = language === 'en' ? 'zh-Hans' : 'en';
  element('photo-title').textContent = localized(sites.pavilion.name);
  base.alt = localized(['资料包中的玄武湖导览底图', 'Xuanwu Lake visitor map from the source package']);
  photo.alt = large.alt = localized(['资料包中的古阅武台实景照片', 'Ancient Parade Platform reference photograph']);
  for (const [id, site] of Object.entries(sites)) {
    markerButtons.get(id).textContent = localized(id === 'pavilion' ? ['古阅武台', 'Parade Platform'] : site.name);
    listButtons.get(id).textContent = localized(id === 'pavilion' ? ['古阅武台', 'Parade Platform'] : site.name);
    markerButtons.get(id).setAttribute('aria-label', localized(site.name));
    listButtons.get(id).setAttribute('aria-label', localized(site.name));
  }
  addSource('terrain-source', [
    '地形采用 Copernicus GLO-30 约 30 米地表高程，垂直基准为 EGM2008。陆地地形垂直放大 2.6 倍。',
    'Terrain uses Copernicus GLO-30 surface elevations at approximately 30 m spacing, referenced to EGM2008. Vertical relief is exaggerated 2.6×.',
  ], 'https://registry.opendata.aws/copernicus-dem/', ['高程产品', 'Elevation dataset']);
  addSource('osm-source', [
    '湖岸、洲屿及道路底数据 © OpenStreetMap 贡献者（ODbL）。',
    'Shoreline, island and road base data © OpenStreetMap contributors (ODbL).',
  ], 'https://www.openstreetmap.org/copyright', ['地图资料署名', 'Map data attribution']);
  addSource('park-source', [
    '景点名称与介绍参考南京市公开资料。',
    'Site names and descriptions draw on public information from the City of Nanjing.',
  ], 'https://www.nanjing.gov.cn/zzb/ywdt/njxx/202407/t20240730_4726506.html', ['南京市玄武湖景点介绍', 'Nanjing’s introduction to Xuanwu Lake']);
  updateView();
  renderSelection();
}

function displayMarkers(points, angle) {
  for (const [id, button] of markerButtons) {
    const point = points[id];
    button.hidden = !point;
    if (point) {
      button.style.left = point[0] + 'px';
      button.style.top = point[1] + 'px';
    }
  }
  element('compass').style.transform = 'rotate(' + angle + 'rad)';
}

function updateView() {
  const isMap = view === 'map';
  base.hidden = !isMap;
  element('model').hidden = isMap;
  element('markers').hidden = isMap;
  element('zoom-controls').hidden = isMap;
  if (isMap) element('compass').style.transform = '';
  for (const button of element('view-controls').querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(view === button.dataset.view));
    button.disabled = !viewer && button.dataset.view !== 'map';
  }
  element('help').textContent = localized(isMap ? mapHelp : labels.help);
  element('map-status').textContent = viewer ? '' : localized(unavailable);
  element('focus').disabled = !viewer;
}

function renderSelection() {
  const site = sites[selected];
  element('site-kind').textContent = localized(site.kind);
  element('site-name').textContent = localized(site.name);
  element('site-description').textContent = localized(site.description);
  element('open-photo').hidden = selected !== 'pavilion';
  for (const [id, button] of markerButtons) button.setAttribute('aria-pressed', String(id === selected));
  for (const [id, button] of listButtons) button.setAttribute('aria-pressed', String(id === selected));
}

function selectSite(id) {
  selected = id;
  renderSelection();
  if (focused) viewer?.focus(id);
}

for (const id of Object.keys(sites)) {
  const marker = document.createElement('button');
  marker.type = 'button';
  marker.className = 'marker';
  marker.dataset.site = id;
  marker.hidden = true;
  marker.addEventListener('click', () => selectSite(id));
  markerButtons.set(id, marker);
  element('markers').append(marker);

  const list = document.createElement('button');
  list.type = 'button';
  list.dataset.site = id;
  list.addEventListener('click', () => selectSite(id));
  listButtons.set(id, list);
  element('site-list').append(list);
}

element('view-controls').addEventListener('click', event => {
  const next = event.target.closest('button[data-view]')?.dataset.view;
  if (!next) return;
  view = next;
  focused = false;
  updateView();
  viewer?.setView(view);
});
element('language').addEventListener('click', () => {
  language = language === 'en' ? 'zh-Hans' : 'en';
  try { localStorage.setItem('xuanwuDioramaLanguage', language); } catch {}
  renderLanguage();
});
element('focus').addEventListener('click', () => {
  if (!viewer) return;
  view = 'scene';
  focused = true;
  updateView();
  viewer.setView('scene');
  viewer.focus(selected);
});
element('zoom-in').addEventListener('click', () => viewer?.zoom(.80));
element('zoom-out').addEventListener('click', () => viewer?.zoom(1.25));
element('reset').addEventListener('click', () => {
  focused = false;
  viewer?.reset();
});
const dialog = element('photo-dialog');
element('open-photo').addEventListener('click', () => {
  if (!large.getAttribute('src')) large.src = pavilionPhoto;
  dialog.showModal();
});

try {
  viewer = createViewer(element('model'), displayMarkers);
} catch (error) {
  console.error(error);
  view = 'map';
}
renderLanguage();

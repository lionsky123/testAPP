const chinese = 'zh-Hans';
const english = 'en';
const preferenceKey = 'westLakeLanguage';

const strings = {
  westLake: ['西湖', 'West Lake'],
  location: ['西湖景区', 'West Lake'],
  viewerTitle: ['西湖景区 · 网页渲染', 'West Lake · Web Viewer'],
  modelCanvas: ['可旋转的西湖景区三维模型', 'Rotatable 3D model of West Lake'],
  building: ['正在生成沙盘…', 'Building the model…'],
  orbitHint: ['拖动旋转 · 双指或滚轮缩放', 'Drag to rotate · pinch or scroll to zoom'],
  reset: ['复位视角', 'Reset View'],
  enterVR: ['进入 VR', 'Enter VR'],
  exitVR: ['退出 VR', 'Exit VR'],
  openMR: ['打开西湖 MR', 'Open West Lake MR'],
  graphicsLost: ['图形资源已释放。请关闭其他三维预览后重新载入页面。',
    'Graphics resources were released. Close other 3D previews, then reload this page.'],
  openFromApp: ['{site} · 请在 Vision Pro 的「西湖模型测试」中打开网页渲染，即可点铭牌进入 MR。',
    '{site} · To enter MR from a plaque, open the web viewer from the West Lake app on Vision Pro.'],
  panoramaDestination: ['{site}全景', '{site} panorama'],
  galleryDestination: ['{site}实景相册', '{site} photo gallery'],
  mrDestination: ['西湖 MR', 'West Lake MR'],
  openDestination: ['打开{destination}', 'Open {destination}'],
  openingDestination: ['正在打开{destination}', 'Opening {destination}'],
  openDestinationFailed: ['未能打开{destination}，请重试。', 'Couldn’t open {destination}. Try again.'],
  exitVRFailed: ['未能退出 VR，请再试一次。', 'Couldn’t exit VR. Try again.'],
  vrTimedOut: ['头显未返回 VR 画面，已退出本次会话。请重新点按“进入 VR”。',
    'The headset didn’t display a VR view, so the session ended. Select Enter VR to try again.'],
  vrPermission: ['请在 Safari 的当前网页中再次点按“进入 VR”，并确认系统提示。',
    'Select Enter VR again on this page in Safari and confirm the system prompt.'],
  vrStartFailed: ['未进入 VR，可再次尝试。', 'Couldn’t enter VR. Try again.'],
  vrHint: ['VR 内捏住沙盘左右拖动 · 轻捏铭牌选择', 'Pinch and drag the model sideways · pinch a plaque to select it'],
  appNoXR: ['当前浏览器未提供 WebXR，请在 Vision Pro 的 Safari 打开',
    'This browser doesn’t support WebXR. Open the viewer in Safari on Vision Pro.'],
  noXR: ['窗口预览 · 当前浏览器未提供沉浸式 VR', 'Window preview · immersive VR is unavailable in this browser'],
  modelReady: ['沙盘已就绪', 'Model ready'],
  modelFailed: ['网页渲染未完成', 'The web viewer couldn’t render the model'],
  graphicsStartupFailed: ['无法启动 WebGL 2。请关闭其他三维页面后重新载入。（{detail}）',
    'WebGL 2 failed to start. Close other 3D pages and reload. ({detail})'],
  sceneStartupFailed: ['沙盘场景无法初始化。请重新载入。（{detail}）',
    'The diorama scene failed to initialize. Reload the page. ({detail})'],
  panoramaLocation: ['西湖 · 360° 全景', 'West Lake · 360° Panorama'],
  siteName: ['{site}', '{site}'],
  panoramaTitle: ['{site} · 360° 全景', '{site} · 360° Panorama'],
  panoramaCanvas: ['可拖动环顾的西湖全景', 'West Lake panorama. Drag to look around.'],
  exitPanorama: ['退出全景空间', 'Exit Panorama'],
  loadingPanorama: ['正在加载全景…', 'Loading panorama…'],
  browsePanoramas: ['浏览全景图', 'Browse panoramas'],
  previous: ['上一张', 'Previous'],
  next: ['下一张', 'Next'],
  unknownSite: ['找不到这个景点。', 'This spot couldn’t be found.'],
  noPanoramas: ['这个景点暂无全景图。', 'No panoramas are available for this spot.'],
  loadingPhoto: ['正在载入第 {number} 张…', 'Loading panorama {number}…'],
  photoStatus: ['{photo} · {number} / {count} · 拖动环顾', '{photo} · {number} / {count} · Drag to look around'],
  photoFailed: ['第 {number} 张全景载入失败。', 'Couldn’t load panorama {number}.'],
  panoramaFailed: ['未能载入全景，请重新载入页面。', 'Couldn’t load the panorama. Reload the page to try again.'],
};

const supported = value => value === english || value === chinese;
const requested = new URL(location.href).searchParams.get('lang');
let saved;
try { saved = localStorage.getItem(preferenceKey); } catch {}
let language = supported(requested) ? requested : supported(saved) ? saved : chinese;
const dynamicText = new Map();
const listeners = new Set();

export function localized(chineseText, englishText) {
  return language === english ? englishText ?? chineseText : chineseText;
}

export function t(key, values = {}) {
  return localized(...strings[key]).replace(/\{(\w+)\}/g, (_, name) => {
    const value = values[name];
    return typeof value === 'function' ? value() : value;
  });
}

export function setText(element, key, values) {
  element.removeAttribute('data-text');
  dynamicText.set(element, { key, values });
  element.textContent = t(key, values);
}

export function localizedURL(path) {
  const url = new URL(path, location.href);
  url.searchParams.set('lang', language);
  return url.href;
}

export function onLanguageChange(listener) {
  listeners.add(listener);
}

export async function fetchPanoramaSites() {
  const response = await fetch('./panoramas.json');
  if (!response.ok) throw new Error('Panorama catalog is unavailable');
  const { sites } = await response.json();
  return sites;
}

function rememberLanguage() {
  try { localStorage.setItem(preferenceKey, language); } catch {}
}

const toggle = document.querySelector('#language-switch');
function applyLanguage() {
  document.documentElement.lang = language;
  toggle.lang = localized(english, chinese);
  toggle.textContent = localized('English', '简体中文');
  for (const element of document.querySelectorAll('[data-text]')) {
    element.textContent = t(element.dataset.text);
  }
  for (const element of document.querySelectorAll('[data-label]')) {
    element.setAttribute('aria-label', t(element.dataset.label));
  }
  for (const link of document.querySelectorAll('[data-language-link]')) {
    link.href = localizedURL(link.href);
  }
  for (const [element, { key, values }] of dynamicText) {
    element.textContent = t(key, values);
  }
  for (const listener of listeners) listener();
}

toggle.addEventListener('click', () => {
  language = localized(english, chinese);
  rememberLanguage();
  history.replaceState(history.state, '', localizedURL(location.href));
  applyLanguage();
});
if (supported(requested)) rememberLanguage();
applyLanguage();

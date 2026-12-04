import {
  Mesh, MeshBasicMaterial, OrbitControls, PerspectiveCamera, Scene, SphereGeometry,
  SRGBColorSpace, TextureLoader, WebGLRenderer,
} from './vendor/three-r187.js';
import { fetchPanoramaSites, localized, setText } from './i18n.js';

const canvas = document.querySelector('#view');
const status = document.querySelector('#progress');
const title = document.querySelector('#site-name');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');

async function showPanorama() {
  const sites = await fetchPanoramaSites();
  const id = new URLSearchParams(location.search).get('site') ?? 'santan';
  const site = sites.find(entry => entry.id === id);
  if (!site) {
    setText(status, 'unknownSite');
    return;
  }
  const name = () => localized(site.name, site.nameEn);
  setText(title, 'siteName', { site: name });
  setText(document.querySelector('title'), 'panoramaTitle', { site: name });
  if (!site.photos.length) {
    setText(status, 'noPanoramas');
    return;
  }

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  const camera = new PerspectiveCamera(65, 1, 0.005, 35);
  camera.position.z = 0.01;
  const sphere = new SphereGeometry(24, 128, 64);
  sphere.scale(-1, 1, 1);
  const material = new MeshBasicMaterial({ toneMapped: false });
  const sky = new Mesh(sphere, material);
  sky.visible = false;
  scene.add(sky);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = controls.enableZoom = false;
  controls.rotateSpeed = -0.45;
  const render = () => renderer.render(scene, camera);
  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    render();
  }
  controls.addEventListener('change', render);
  window.addEventListener('resize', resize);
  resize();

  const loader = new TextureLoader();
  let index = 0;
  async function displayPhoto(photoIndex) {
    index = photoIndex;
    previous.disabled = next.disabled = true;
    const number = index + 1;
    setText(status, 'loadingPhoto', { number });
    const photo = site.photos[index];
    try {
      const texture = await loader.loadAsync(photo.file);
      texture.colorSpace = SRGBColorSpace;
      material.map?.dispose();
      material.map = texture;
      material.needsUpdate = true;
      sky.rotation.y = (photo.heading * 2 + 0.5) * Math.PI;
      sky.visible = true;
      render();
      setText(status, 'photoStatus', {
        photo: () => localized(photo.title, photo.titleEn), number, count: site.photos.length,
      });
    } catch {
      setText(status, 'photoFailed', { number });
    } finally {
      previous.disabled = index === 0;
      next.disabled = index === site.photos.length - 1;
    }
  }
  previous.addEventListener('click', () => { void displayPhoto(index - 1); });
  next.addEventListener('click', () => { void displayPhoto(index + 1); });
  await displayPhoto(0);
}

showPanorama().catch(() => { setText(status, 'panoramaFailed'); });

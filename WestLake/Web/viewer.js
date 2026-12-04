import {
  Scene, Group, Color, PerspectiveCamera, WebGLRenderer, HemisphereLight, DirectionalLight, DoubleSide,
  ACESFilmicToneMapping, CanvasTexture, Mesh, MeshBasicMaterial, OrbitControls, PlaneGeometry, Raycaster, Sprite, SpriteMaterial,
  Box3, Matrix4, SRGBColorSpace, Vector2, Vector3,
} from './vendor/three-r187.js';
import { generateWestLake, updatePlaqueLabel } from './diorama.js';
import { lakeLevel, plinthRadius } from './landscape.js';
import { fetchPanoramaSites, localized, localizedURL, onLanguageChange, setText, t } from './i18n.js';

const previewCanvas = document.querySelector('#view');
const enter = document.querySelector('#enter');
const progress = document.querySelector('#progress');
const hint = document.querySelector('#hint');
const notice = document.querySelector('#notice');
const mrLink = document.querySelector('#open-mr');
const appPreview = location.hash === '#vision-mr';

function message(key, values) {
  mrLink.hidden = true;
  setText(notice, key, values);
  notice.hidden = false;
}

function drawVRExit(button) {
  const map = button.material.map;
  const canvas = map.image;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#15302c';
  context.strokeStyle = '#bce5d5';
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(6, 6, 372, 116, 42);
  context.fill();
  context.stroke();
  context.strokeStyle = '#edf9f4';
  context.lineWidth = 7;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(99, 64);
  context.lineTo(59, 64);
  context.lineTo(74, 49);
  context.moveTo(59, 64);
  context.lineTo(74, 79);
  context.stroke();
  context.fillStyle = '#edf9f4';
  context.font = '600 52px "PingFang SC", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(t('exitVR'), 224, 66, 212);
  map.needsUpdate = true;
}

function makeVRExit() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const plane = new PlaneGeometry(0.155, 0.052);
  const material = new MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const button = new Mesh(plane, material);
  button.name = 'VR exit';
  button.renderOrder = 10;
  const back = new Mesh(plane, material);
  back.rotation.y = Math.PI;
  back.renderOrder = button.renderOrder;
  button.add(back);
  button.visible = false;
  return button;
}

function makeVRReticle() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  context.beginPath();
  context.arc(48, 48, 24, 0, Math.PI * 2);
  context.strokeStyle = '#102825';
  context.lineWidth = 18;
  context.stroke();
  context.strokeStyle = '#ffffff';
  context.lineWidth = 8;
  context.stroke();
  context.beginPath();
  context.arc(48, 48, 5, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  const map = new CanvasTexture(canvas);
  const material = new SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false });
  const reticle = new Sprite(material);
  reticle.name = 'VR 准星';
  reticle.scale.set(0.038, 0.038, 1);
  reticle.renderOrder = 20;
  reticle.visible = false;
  return reticle;
}

function createRenderer() {
  const profiles = [
    { antialias: true, powerPreference: 'high-performance', maxPixelRatio: 1.5 },
    { antialias: false, powerPreference: 'default', maxPixelRatio: 1 },
  ];
  const failures = [];

  for (const [index, { antialias, powerPreference, maxPixelRatio }] of profiles.entries()) {
    // A canvas retains the attributes of its first successful context.
    const canvas = index === 0 ? previewCanvas : previewCanvas.cloneNode();
    let context;
    let renderer;
    let creationError;
    const recordCreationError = event => { creationError = event.statusMessage; };
    canvas.addEventListener('webglcontextcreationerror', recordCreationError);
    try {
      context = canvas.getContext('webgl2', { alpha: true, antialias, powerPreference });
      if (!context || context.isContextLost()) {
        throw new Error(creationError || 'No usable WebGL 2 context');
      }
      renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias });
      renderer.setPixelRatio(Math.min(devicePixelRatio, maxPixelRatio));
      if (canvas !== previewCanvas) previewCanvas.replaceWith(canvas);
      return renderer;
    } catch (error) {
      failures.push(error);
      context?.getExtension('WEBGL_lose_context')?.loseContext();
      renderer?.dispose();
    } finally {
      canvas.removeEventListener('webglcontextcreationerror', recordCreationError);
    }
  }
  throw new AggregateError(failures, failures.at(-1).message);
}

function start(renderer, sites) {
  const canvas = renderer.domElement;
  let placement = { scale: 1.30, vrEyeToLake: 0.68 };
  void fetch('./placement.json').then(response => response.ok ? response.json() : null).then(value => {
    if (value?.scale > 0 && value?.vrEyeToLake >= 0) placement = value;
  }).catch(() => {}); // A failed settings request shouldn't prevent VR or the preview from opening.
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  const scene = new Scene();
  const immersiveBackground = new Color(0x172d31);
  scene.add(new HemisphereLight(0xf5f8f2, 0x9aa79c, 2.0));
  const sun = new DirectionalLight(0xf8f9ef, 2.15);
  sun.position.set(-2, 4, 3);
  scene.add(sun);

  const model = new Group();
  scene.add(model);
  const camera = new PerspectiveCamera(38, 1, 0.015, 30);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 0.12;
  controls.maxDistance = 5;
  controls.maxPolarAngle = Math.PI * 0.9;
  let needsFrame = true;
  let lost = false;
  let ready = false;
  let supported = false;
  let activeSession = null;
  let needsPlacement = false;
  let startupTimer;
  const xr = navigator.xr;
  const canRequestVR = isSecureContext && typeof xr?.requestSession === 'function';

  function reset() {
    const distance = Math.max(1, 1.35 / camera.aspect);
    camera.position.set(0.48, 1.31, 1.55).multiplyScalar(distance);
    controls.target.set(0, 0.045, 0);
    controls.update();
    needsFrame = true;
  }
  function resize() {
    if (renderer.xr.isPresenting) return;
    const { width, height } = canvas.getBoundingClientRect();
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    needsFrame = true;
  }
  resize();
  reset();
  window.addEventListener('resize', resize);
  document.querySelector('#reset').addEventListener('click', reset);
  controls.addEventListener('change', () => { needsFrame = true; });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    enter.disabled = true;
    if (activeSession) void activeSession.end().catch(() => {});
    message('graphicsLost');
  });
  const water = generateWestLake(model);
  const tableBounds = new Box3().setFromObject(model);
  const plaques = model.children.filter(object => object.userData.landmark);
  const exitButton = makeVRExit();
  function plaqueName(plaque) {
    const site = sites.get(plaque.userData.panoramaID);
    return localized(site?.name ?? plaque.userData.originalName, site?.nameEn);
  }
  function updateLabels() {
    for (const plaque of plaques) updatePlaqueLabel(plaque, plaqueName(plaque));
    drawVRExit(exitButton);
    needsFrame = true;
  }
  updateLabels();
  onLanguageChange(updateLabels);
  const reticle = makeVRReticle();
  scene.add(exitButton, reticle);
  const eye = new Vector3();
  const aimDirection = new Vector3();
  let aimedTarget;
  const plaqueTargetMaterial = new MeshBasicMaterial({side:DoubleSide});
  const plaqueTargets = plaques.map(plaque => {
    // Enlarge the invisible target in the plane of the physical sign.
    const target = new Mesh(plaque.geometry,plaqueTargetMaterial);
    target.visible = false;
    target.scale.set(1.24, 1.56, 1);
    plaque.add(target);
    return target;
  });
  const selectedPlaques = new Map();
  const raycaster = new Raycaster();
  const tableRay = raycaster.ray.clone();
  const inverseTable = new Matrix4();
  const dragPosition = new Vector3();
  const dragRayDirection = new Vector3();
  const pointer = new Vector2();
  let tap = null;
  let gesture;
  let switchingImmersion = false;

  function visiblePlaque() {
    return raycaster.intersectObjects(plaques, false).find(({ uv }) =>
      uv.x >= .025 && uv.x <= .975 && uv.y >= .04 && uv.y <= .96)?.object;
  }

  function plaqueAt(clientX, clientY) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set((clientX - bounds.left) / bounds.width * 2 - 1,
                1 - (clientY - bounds.top) / bounds.height * 2);
    raycaster.setFromCamera(pointer, camera);
    return visiblePlaque();
  }

  async function openLandmark(plaque, session) {
    const site = plaque.userData.panoramaID;
    const name = () => plaqueName(plaque);
    const gallery = appPreview && site === 'huxinting';
    const returnToViewer = gallery || site === 'lingyin';
    const showPhotos = returnToViewer || Boolean(session) || site === 'santan';
    if (!appPreview && !showPhotos) {
      message('openFromApp', { site: name });
      return;
    }
    if (switchingImmersion) return;
    switchingImmersion = true;
    const photoDestination = gallery ? 'galleryDestination' : 'panoramaDestination';
    const destination = () => t(showPhotos ? photoDestination : 'mrDestination', { site: name });
    if (appPreview) {
      const path = showPhotos ? '/panorama/' + site : '/mr';
      const returnQuery = session || returnToViewer ? '?return=viewer' : '';
      mrLink.href = localizedURL('local-testapp-westlake://immersive' + path + returnQuery);
    } else {
      mrLink.href = localizedURL('./panorama.html?site=' + encodeURIComponent(site));
    }
    setText(mrLink, 'openDestination', { destination });
    try {
      // Finish presenting Safari's immersive space before requesting the app's.
      if (session) await session.end();
      message('openingDestination', { destination });
      mrLink.hidden = false;
      location.assign(mrLink.href);
    } catch {
      message('openDestinationFailed', { destination });
      mrLink.hidden = false;
    } finally {
      switchingImmersion = false;
    }
  }

  canvas.addEventListener('pointerdown', event => {
    tap = null;
    if (activeSession || !event.isPrimary || event.button !== 0) return;
    const plaque = plaqueAt(event.clientX, event.clientY);
    if (plaque) tap = { id: event.pointerId, x: event.clientX, y: event.clientY, plaque };
  });
  canvas.addEventListener('pointermove', event => {
    if (tap && Math.hypot(tap.x - event.clientX, tap.y - event.clientY) > 8) tap = null;
    if (!activeSession && event.pointerType === 'mouse' && event.buttons === 0) {
      canvas.style.cursor = plaqueAt(event.clientX, event.clientY) ? 'pointer' : '';
    }
  });
  canvas.addEventListener('pointerup', event => {
    const selection = tap;
    tap = null;
    if (activeSession || !selection || event.pointerId !== selection.id ||
        Math.hypot(selection.x - event.clientX, selection.y - event.clientY) > 8) return;
    if (plaqueAt(event.clientX, event.clientY) === selection.plaque) void openLandmark(selection.plaque);
  });
  canvas.addEventListener('pointercancel', () => { tap = null; });

  function targetAlongRay() {
    if (exitButton.visible && raycaster.intersectObject(exitButton, true).length) return exitButton;
    const plaque = visiblePlaque();
    if (plaque) return plaque;
    const nearby = raycaster.intersectObjects(plaqueTargets, false);
    const centreDistance = ({uv}) => (uv.x-.5)**2+(uv.y-.5)**2;
    nearby.sort((a, b) => centreDistance(a) - centreDistance(b));
    return nearby[0]?.object.parent;
  }

  function updateVRReticle(orientation) {
    // Safari exposes eye gaze at the pinch, so the idle reticle uses head direction.
    aimDirection.set(0, 0, -1).applyQuaternion(orientation).normalize();
    reticle.position.copy(eye).addScaledVector(aimDirection, 1.4);
    reticle.visible = true;
    raycaster.camera = renderer.xr.getCamera().cameras[0];
    raycaster.ray.set(eye, aimDirection);
    aimedTarget = raycaster.camera && !gesture?.moved ? targetAlongRay() : undefined;
    reticle.material.color.setHex(gesture?.moved && gesture.rotates ? 0xb8dafe : aimedTarget ? 0x75f29d : 0xffffff);
  }

  function findVRPlaque(event) {
    const reference = renderer.xr.getReferenceSpace();
    const view = renderer.xr.getCamera().cameras[0];
    if (!reference || !view || needsPlacement) return;
    const pose = event.frame.getPose(event.inputSource.targetRaySpace, reference);
    if (!pose) {
      raycaster.ray.set(eye, aimDirection);
      return aimedTarget;
    }
    const { position, orientation } = pose.transform;
    raycaster.camera = view;
    raycaster.ray.origin.set(position.x, position.y, position.z);
    raycaster.ray.direction.set(0, 0, -1).applyQuaternion(orientation);
    const target = targetAlongRay();
    if (target) return target;
    if (raycaster.ray.direction.dot(aimDirection) > 0.985) return aimedTarget;
  }

  function readDragPosition(frame, reference, space, useRay) {
    const pose = frame.getPose(space, reference);
    if (!pose) return false;
    const { position, orientation } = pose.transform;
    dragPosition.set(position.x, position.y, position.z);
    if (useRay) {
      dragRayDirection.set(0, 0, -1).applyQuaternion(orientation);
      dragPosition.addScaledVector(dragRayDirection, 0.8);
    }
    return true;
  }

  function startVRSelection(event) {
    const reference = renderer.xr.getReferenceSpace();
    if (!reference || needsPlacement || gesture) return;
    const plaque = findVRPlaque(event);
    inverseTable.copy(model.matrixWorld).invert();
    tableRay.copy(raycaster.ray).applyMatrix4(inverseTable);
    if (!plaque && !tableRay.intersectsBox(tableBounds)) return;

    const source = event.inputSource;
    const hasGrip = source.gripSpace && readDragPosition(event.frame, reference, source.gripSpace, false);
    const space = hasGrip ? source.gripSpace : source.targetRaySpace;
    const hasPosition = hasGrip || readDragPosition(event.frame, reference, space, true);
    const right = new Vector3(-aimDirection.z, 0, aimDirection.x);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    gesture = {
      source, space, useRay: !hasGrip, start: hasPosition ? dragPosition.clone() : null,
      right: right.normalize(), yaw: model.rotation.y,
      rotates: plaque !== exitButton, moved: false,
    };
    if (plaque) {
      selectedPlaques.set(source, plaque);
      plaque.material.color.setHex(0xa9efc1);
    }
  }

  function updateVRGesture(frame, reference) {
    if (!gesture || !reference || !readDragPosition(frame, reference, gesture.space, gesture.useRay)) return;
    gesture.start ??= dragPosition.clone();
    const delta = dragPosition.sub(gesture.start);
    const horizontal = delta.dot(gesture.right);
    const dragThreshold = 0.018;
    if (!gesture.moved) {
      if (Math.hypot(horizontal, delta.y) < dragThreshold) return;
      gesture.moved = true;
      clearVRHighlight(gesture.source);
    }
    if (gesture.rotates) {
      const travelled = Math.max(0, Math.abs(horizontal) - dragThreshold);
      model.rotation.y = gesture.yaw + 5 * travelled * Math.sign(horizontal);
    }
  }

  function finishVRSelection(event) {
    if (gesture && gesture.source !== event.inputSource) return;
    updateVRGesture(event.frame, renderer.xr.getReferenceSpace());
    if (gesture?.moved) return;
    const plaque = gesture ? selectedPlaques.get(event.inputSource) : findVRPlaque(event);
    if (plaque === exitButton) {
      void event.target.end().catch(() => message('exitVRFailed'));
    } else if (plaque) {
      void openLandmark(plaque, event.target);
    }
  }

  function clearVRHighlight(source) {
    const plaque = selectedPlaques.get(source);
    selectedPlaques.delete(source);
    if (plaque && ![...selectedPlaques.values()].includes(plaque)) plaque.material.color.setHex(0xffffff);
  }

  function clearVRSelection(event) {
    clearVRHighlight(event.inputSource);
    if (gesture?.source === event.inputSource) gesture = undefined;
  }

  function setVRPlaques(presenting) {
    const size = 1.4;
    for (const plaque of plaques) {
      plaque.scale.multiplyScalar(presenting ? size : 1 / size);
      plaque.material.depthTest = !presenting;
      plaque.material.color.setHex(0xffffff);
    }
    selectedPlaques.clear();
  }

  // Report startup errors before announcing that the model can be used.
  renderer.render(scene, camera);

  let lastFrame = -Infinity;
  renderer.setAnimationLoop((now, frame) => {
    const inVR = renderer.xr.isPresenting;
    if (lost || (!inVR && document.hidden)) return;
    const space = inVR ? renderer.xr.getReferenceSpace() : null;
    const pose = frame && space && frame.getViewerPose(space);
    if (inVR && needsPlacement && !pose?.views.length) return;
    if (pose?.views.length) {
      const a = pose.views[0].transform.position;
      const b = pose.views[1]?.transform.position ?? a;
      eye.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    }
    if (inVR && needsPlacement) {
      const { scale, vrEyeToLake } = placement;
      const orientation = pose.transform.orientation;
      const forward = new Vector3(0, 0, -1).applyQuaternion(orientation);
      forward.y = 0;
      if (forward.lengthSq() < 1e-6) {
        const headRight = new Vector3(1, 0, 0).applyQuaternion(orientation);
        forward.set(headRight.z, 0, -headRight.x);
      }
      forward.normalize();
      const right = new Vector3(-forward.z, 0, forward.x);
      const distance = plinthRadius * scale + 0.05;
      model.scale.setScalar(scale);
      model.position.copy(eye).addScaledVector(forward, distance);
      model.position.y -= vrEyeToLake + lakeLevel * scale;
      model.rotation.y = Math.atan2(-right.z, right.x);
      model.visible = true;
      exitButton.position.copy(model.position)
        .addScaledVector(right, -0.33 * scale).addScaledVector(forward, 0.12 * scale);
      exitButton.position.y += (lakeLevel + 0.07) * scale;
      exitButton.lookAt(eye);
      exitButton.visible = true;
      scene.updateMatrixWorld();
      needsPlacement = false;
      clearTimeout(startupTimer);
    }
    if (inVR && frame) updateVRGesture(frame, space);
    if (pose?.views.length) updateVRReticle(pose.transform.orientation);
    // Keep XR at the headset's cadence. Limit idle window redraws of the
    // landscape, while still responding immediately to orbit and zoom.
    if (!inVR && !needsFrame && (!ready || now - lastFrame < 1000 / 30 - 1)) return;
    water.advance(now * 0.001);
    renderer.render(scene, camera);
    lastFrame = now;
    needsFrame = false;
  });

  // Keep requestSession on the button's user activation. All model resources
  // have arrived before Safari takes over the immersive space.
  const savedPosition = camera.position.clone();
  const savedTarget = controls.target.clone();
  let savedFov = camera.fov;
  enter.addEventListener('click', async () => {
    if (activeSession || switchingImmersion || !ready || !supported || lost) return;
    notice.hidden = true;
    mrLink.hidden = true;
    try {
      const request = xr.requestSession('immersive-vr');
      enter.disabled = true;
      const session = await request;
      activeSession = session;
      scene.background = immersiveBackground;
      savedPosition.copy(camera.position);
      savedTarget.copy(controls.target);
      savedFov = camera.fov;
      controls.enabled = false;
      camera.position.set(0, 0, 0);
      camera.quaternion.identity();
      needsPlacement = true;
      model.visible = false;
      setVRPlaques(true);
      session.addEventListener('selectstart', startVRSelection);
      session.addEventListener('select', finishVRSelection);
      session.addEventListener('selectend', clearVRSelection);
      session.addEventListener('end', () => {
        session.removeEventListener('selectstart', startVRSelection);
        session.removeEventListener('select', finishVRSelection);
        session.removeEventListener('selectend', clearVRSelection);
        setVRPlaques(false);
        exitButton.visible = false;
        reticle.visible = false;
        aimedTarget = undefined;
        gesture = undefined;
        clearTimeout(startupTimer);
        activeSession = null;
        scene.background = null;
        needsPlacement = false;
        model.visible = true;
        model.position.set(0, 0, 0);
        model.rotation.set(0, 0, 0, 'XYZ');
        model.scale.setScalar(1);
        controls.enabled = true;
        camera.position.copy(savedPosition);
        controls.target.copy(savedTarget);
        camera.fov = savedFov;
        controls.update();
        requestAnimationFrame(resize);
        enter.disabled = lost;
        needsFrame = true;
      }, { once: true });
      await renderer.xr.setSession(session);
      if (activeSession === session && needsPlacement) {
        startupTimer = setTimeout(() => {
          if (activeSession !== session || !needsPlacement) return;
          message('vrTimedOut');
          void session.end().catch(() => {});
        }, 8000);
      }
    } catch (error) {
      clearTimeout(startupTimer);
      if (activeSession) await activeSession.end().catch(() => {});
      enter.disabled = lost;
      message(error.name === 'SecurityError' ? 'vrPermission' : 'vrStartFailed');
      console.error(error);
    }
  });
  const checkXR = async () => {
    // The app opened this page on Vision Pro. Let the actual session request
    // report a system or permission error even if a capability probe fails.
    supported = canRequestVR && appPreview;
    if (canRequestVR && !appPreview) {
      try { supported = await xr.isSessionSupported('immersive-vr'); }
      catch { supported = false; }
    }
    enter.disabled = !supported || !ready || lost;
    setText(hint, supported ? 'vrHint' : (appPreview ? 'appNoXR' : 'noXR'));
  };
  ready = true;
  setText(progress, 'modelReady');
  void checkXR();
}

let renderer;
try {
  const sites = await fetchPanoramaSites().catch(() => []);
  renderer = createRenderer();
  start(renderer, new Map(sites.map(site => [site.id, site])));
} catch (error) {
  setText(progress, 'modelFailed');
  enter.disabled = true;
  const detail = String(error?.message ?? error).slice(0, 140);
  message(renderer ? 'sceneStartupFailed' : 'graphicsStartupFailed', { detail });
  console.error('West Lake viewer startup failed', error);
}

# West Lake Scenic Diorama

testAPP is a research prototype for exploring a scenic-area diorama on Apple Vision Pro. It includes a procedural Three.js overview of West Lake, a reduced RealityKit scene, native landmark photo experiences, and ScenicAnnotator, a browser tool for marking up basemaps and attaching reference photographs.

这是一个面向 Apple Vision Pro 的景区沙盘研究原型。项目包含西湖网页沙盘、原生 RealityKit 场景与景点照片体验、景区标注工作台，以及西湖和玄武湖的独立网页案例。

## Run on visionOS

Install Xcode with the visionOS SDK and simulator runtime. The included project was tested with Xcode 27.2.

1. Open `testAPP.xcodeproj` in Xcode and select the `testAPP` scheme.
2. Select an Apple Vision Pro simulator or a connected device and run. For a physical device, select your development team and use a bundle identifier available to that team.
3. Choose **Web Viewer** for the Three.js diorama in Safari or **Enter MR** for the reduced native scene. On compatible headsets, **Enter VR** in Safari starts an immersive WebXR session.

The app serves the viewer's packaged HTML, JavaScript, and media over a loopback HTTP connection on the headset. Safari constructs and renders the overview locally with Three.js and WebGL 2. Supported landmark labels can open native experiences, such as the Lingyin Temple panorama or the Lake Pavilion photo gallery.

Build the simulator target without signing:

```sh
xcodebuild -project testAPP.xcodeproj -scheme testAPP \
  -destination 'generic/platform=visionOS Simulator' \
  -derivedDataPath /tmp/testAPP-derived CODE_SIGNING_ALLOWED=NO build
```

## Preview in a desktop browser

From the repository root, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

| Preview | What it contains |
| --- | --- |
| [West Lake web viewer](http://127.0.0.1:8000/WestLake/Web/) | The broad procedural overview used by the headset prototype |
| [ScenicAnnotator](http://127.0.0.1:8000/Tools/ScenicAnnotator/) | Bilingual basemap annotation, reference photo attachments, and ZIP export for AI-assisted model authoring |
| [West Lake standalone case](http://127.0.0.1:8000/Tools/WestLakeDiorama/) | A focused Broken Bridge case |
| [Xuanwu Lake standalone case](http://127.0.0.1:8000/Tools/XuanwuLakeDiorama/) | The Xuanwu Lake overview and Ancient Parade Platform case |

The desktop previews run from the checked-in files. Native visionOS experiences are available when the viewer is opened through the app. To rebuild the standalone HTML specimens, run `node Tools/WestLakeDiorama/build.mjs` and `node Tools/XuanwuLakeDiorama/build.mjs` with Node.js and npm installed.

## Research manuscript and model archive / 论文与模型下载

This prototype accompanies the manuscript *Lightweight Construction of Scenic Area Dioramas for Augmented Reality*. The original West Lake model discussed in the manuscript, `WestLake.usdz` (approximately 1.85 GB), is available separately on Baidu Netdisk because of its size.

- Shared folder / 分享文件：**WestLake Project Models**
- Download / 下载：[Baidu Netdisk / 百度网盘](https://pan.baidu.com/s/1HOXVfTL_ea_CtPWfKwCHBw)
- Extraction code / 提取码：`1949`

The application uses the bundled reduced model, [`WestLake/Native/Scenery.usdz`](WestLake/Native/Scenery.usdz), for its RealityKit scene. The browser and simulator previews use the resources already supplied in this repository.

## Repository layout

- [`WestLake/`](WestLake/) contains the visionOS source, browser viewer, and runtime assets.
- [`Tools/`](Tools/) contains ScenicAnnotator, the standalone case studies, and asset preparation scripts. Regenerating native media requires the corresponding original inputs and intermediate mesh exports.
- [`testAPP.xcodeproj/`](testAPP.xcodeproj/) is the Xcode project for the Vision Pro app.

Third-party software notices are included alongside the vendored components. Maps, photographs, and other third-party media remain subject to their source terms.

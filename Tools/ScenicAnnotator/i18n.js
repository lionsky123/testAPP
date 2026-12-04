'use strict';

const scenicLanguage = (() => {
  const preferenceKey = 'scenicAnnotatorLanguage';
  let language = 'zh-Hans';
  try {
    if (localStorage.getItem(preferenceKey) === 'en') language = 'en';
  } catch {}

  const strings = {
    title: ['景区标注工作台', 'Scenic Area Annotation Workbench'],
    projectName: ['项目名称', 'Project name'],
    defaultProject: ['西湖沙盘', 'West Lake Diorama'],
    untitledProject: ['景区沙盘', 'Scenic Area Diorama'],
    scenicArea: ['景区名称', 'Scenic area'],
    scenicAreaExample: ['如 浙江省杭州市西湖景区', 'e.g. West Lake, Hangzhou'],
    openPackage: ['打开资料包', 'Open Package'],
    exportPackage: ['导出 AI 资料包', 'Export AI Package'],
    exportSuffix: ['AI建模资料', 'AI-modeling-package'],
    featureHeading: ['地图要素', 'Map Features'],
    featureCount: ['{count} 个要素', '{count} feature{plural}'],
    referenceCount: ['{count} 张参考图', '{count} reference photo{plural}'],
    vertexCount: ['{count} 个顶点', '{count} vert{ending}'],
    layerCount: ['{count} 个地形或道路要素', '{count} terrain or road feature{plural}'],
    landmarkCount: ['{count} 个景点', '{count} landmark{plural}'],
    drawingType: ['绘制类型', 'Drawing type'],
    drawOutline: ['绘制轮廓', 'Draw Outline'],
    drawCenterline: ['绘制中心线', 'Draw Centerline'],
    featureEmpty: ['先标地形、水域和道路，再圈选可点选的景点。', 'Mark terrain, water and roads first, then outline selectable landmarks.'],
    basemapAnnotation: ['底图标注', 'Basemap annotation'],
    importBasemap: ['导入底图', 'Import Basemap'],
    mapTools: ['地图工具', 'Map tools'],
    select: ['选择', 'Select'],
    resumeDrawing: ['继续绘制', 'Resume Drawing'],
    pan: ['平移', 'Pan'],
    zoomOut: ['缩小', 'Zoom out'],
    zoomIn: ['放大', 'Zoom in'],
    fitMap: ['适应', 'Fit Map'],
    waterPreview: ['水面预览', 'Water Preview'],
    mapCanvas: ['底图和地图要素', 'Basemap and map features'],
    mapEmpty: ['添加一张景区俯视图', 'Add an overhead map of the scenic area'],
    imageFormats: ['支持 PNG、JPEG 和 WebP。', 'Supports PNG, JPEG and WebP.'],
    chooseBasemap: ['选择底图', 'Choose Basemap'],
    undoVertex: ['撤销顶点', 'Undo Vertex'],
    cancel: ['取消', 'Cancel'],
    realDistance: ['实地距离（米）', 'Ground distance (m)'],
    finishOutline: ['完成轮廓', 'Finish Outline'],
    finishLine: ['完成线段', 'Finish Line'],
    saveScale: ['保存比例', 'Save Scale'],
    saveAxis: ['保存轴线', 'Save Axis'],
    noBasemap: ['尚未导入底图', 'No basemap imported'],
    mapSettings: ['底图资料和比例尺', 'Basemap Details and Scale'],
    source: ['来源与授权说明', 'Source and permission'],
    sourceExample: ['例如 景区授权总平图', 'e.g. Site plan used with permission'],
    metersPerPixel: ['每像素米数', 'Meters per pixel'],
    leaveBlank: ['未知留空', 'Leave blank if unknown'],
    northOffset: ['正北偏角（°）', 'True north offset (°)'],
    northExample: ['从图上方顺时针', 'Clockwise from the top of the map'],
    calibrateScale: ['用两点标定比例', 'Calibrate with Two Points'],
    scaleSummary: ['{px} px 对应 {meters} 米', '{px} px represents {meters} m'],
    detailHeading: ['要素资料', 'Feature Details'],
    detailsEmpty: ['选择要素后，可以命名、记录尺寸和绑定参考图片。', 'Select a feature to name it, record dimensions and attach reference photos.'],
    name: ['名称', 'Name'],
    type: ['类型', 'Type'],
    modelNotes: ['建模备注', 'Modeling notes'],
    modelExample: ['例如 保留单孔拱和桥面坡度', 'e.g. Preserve the single arch and deck slope'],
    widthPixels: ['宽度（底图像素）', 'Width (basemap pixels)'],
    heightMeters: ['已知高度（米）', 'Known height (m)'],
    bridgeType: ['桥梁形式', 'Bridge type'],
    unknown: ['未知', 'Unknown'],
    singleArch: ['单孔拱桥', 'Single-arch bridge'],
    multiArch: ['多孔拱桥', 'Multi-arch bridge'],
    flatBridge: ['平桥', 'Flat bridge'],
    markAxis: ['标记桥轴线', 'Mark Bridge Axis'],
    clearAxis: ['清除轴线', 'Clear Axis'],
    markedAxis: ['已标记轴线 · {px} px', 'Axis marked · {px} px'],
    axisHint: ['在底图上点按桥的两端，记录桥长和走向。', 'Select both ends of the bridge to record its length and alignment.'],
    waterType: ['水域类别', 'Water type'],
    lake: ['湖泊', 'Lake'],
    river: ['河流', 'River'],
    references: ['参考图片', 'Reference Photos'],
    addPhotos: ['添加图片', 'Add Photos'],
    referencesEmpty: ['可绑定多个角度的实景图，并标明各图的用途。', 'Attach photos from several angles and explain what each one shows.'],
    redrawOutline: ['重画轮廓', 'Redraw Outline'],
    redrawCenterline: ['重画中心线', 'Redraw Centerline'],
    deleteFeature: ['删除要素', 'Delete Feature'],
    deleteConfirm: ['删除“{name}”及其参考图？', 'Delete “{name}” and its reference photos?'],
    photoAngle: ['拍摄角度', 'View'],
    photoNotes: ['图片备注', 'Photo notes'],
    photoExample: ['例如 参考桥拱曲线', 'e.g. Shows the curve of the arch'],
    removePhoto: ['移除图片', 'Remove Photo'],
    'photo.unknown': ['未知', 'Unknown'],
    'photo.front': ['正面', 'Front'],
    'photo.side': ['侧面', 'Side'],
    'photo.rear': ['背面', 'Rear'],
    'photo.aerial': ['俯视', 'Overhead'],
    'photo.detail': ['细节', 'Detail'],
    'photo.panorama': ['全景', 'Panorama'],
    'group.terrain': ['地形与道路', 'Terrain and Roads'],
    'group.landmark': ['可点选景点', 'Selectable Landmarks'],
    'kind.boundary': ['沙盘边界', 'Diorama Boundary'],
    'kind.water': ['水域', 'Water Body'],
    'kind.terrain-island': ['岛屿地形', 'Island Terrain'],
    'kind.causeway': ['堤道', 'Causeway'],
    'kind.path': ['道路 / 步道', 'Road / Path'],
    'kind.building': ['建筑', 'Building'],
    'kind.bridge': ['桥梁', 'Bridge'],
    'kind.pagoda': ['塔', 'Pagoda'],
    'kind.island': ['岛屿景点', 'Island Landmark'],
    'kind.area': ['景区范围', 'Scenic Area Extent'],
    'kind.other': ['其他景点', 'Other Landmark'],
    initialStatus: ['导入底图后开始标注。关页前请导出资料包。', 'Import a basemap to start annotating. Export your package before closing the page.'],
    photoRemoved: ['已移除参考图片。', 'Reference photo removed.'],
    replaceMap: ['更换底图会清除当前标注与参考图。确定更换吗？', 'Replacing the basemap will clear the current annotations and reference photos. Continue?'],
    basemapImported: ['底图已导入。选择绘制类型后，在底图上依次点选顶点。', 'Basemap imported. Choose a drawing type and select the vertices on the map.'],
    replacePackage: ['打开资料包会替换当前编辑内容。确定打开吗？', 'Opening a package will replace your current edits. Continue?'],
    importingPackage: ['正在载入底图、地图要素和参考图片。', 'Loading the basemap, map features and reference photos…'],
    packageOpened: ['已打开资料包并恢复 {features}，可继续补充标注。', 'Package opened. Restored {features}.'],
    photosPartial: ['已添加 {photos}。无法读取 {files}。', 'Added {photos}. Could not open {files}.'],
    photosAdded: ['已为“{name}”添加 {photos}。', 'Added {photos} to “{name}”.'],
    drawAxisHint: ['在底图上依次点按桥梁的两个端点。', 'Select the two endpoints of the bridge on the basemap.'],
    drawScaleHint: ['点按底图上两个已知实地距离的点，然后填写距离。', 'Select two points on the basemap and enter their known ground distance.'],
    drawLineHint: ['沿{kind}中心依次标点，完成后保存线段。', 'Mark points along the centerline of the {kind}, then finish the line.'],
    drawPolygonHint: ['沿{kind}边缘标出至少三个顶点，然后完成轮廓。', 'Mark at least three vertices around the {kind}, then finish the outline.'],
    invalidPolygon: ['轮廓需要包围一块面积，且边线不能交叉。请撤销顶点或重新圈选。', 'An outline must enclose an area without crossing edges. Undo a vertex or redraw it.'],
    scaleSaved: ['已保存底图比例尺。', 'Basemap scale saved.'],
    bridgeAxisSaved: ['已保存桥轴线，导出包可直接定位桥的两端。', 'Bridge axis saved. The package will include both endpoints.'],
    lineSaved: ['中心线已保存，可补充名称和建模资料。', 'Centerline saved. Add a name and modeling details.'],
    outlineSaved: ['轮廓已保存，可补充名称和建模资料。', 'Outline saved. Add a name and modeling details.'],
    exporting: ['正在打包底图、地图要素和参考图片。', 'Packaging the basemap, map features and reference photos…'],
    exportComplete: ['已导出 {layers}、{landmarks}和 {photos}。{details}', 'Exported {layers}, {landmarks} and {photos}.{details}'],
    elevationIncluded: [' 包内已附该景区的高程检索说明。', ' The package includes elevation lookup instructions.'],
    missingPhotosIncluded: [' 包内已标明 {landmarks}缺少照片。', ' The package lists {landmarks} with missing photos.'],
    operationError: ['{detail}', '{detail}'],
    exportError: ['导出失败。{detail}', 'Export failed. {detail}'],
    removedFeature: ['已删除要素。', 'Feature deleted.'],
    invalidDimension: ['尺寸需要大于零，未知时留空。', 'Enter a positive dimension, or leave it blank if unknown.'],
    clearedAxis: ['已清除桥轴线。', 'Bridge axis cleared.'],
    drawingCanceled: ['已取消本次绘制。', 'Drawing canceled.'],
    invalidImageType: ['请选择 PNG、JPEG 或 WebP 图片。', 'Choose a PNG, JPEG or WebP image.'],
    invalidImage: ['无法读取图片 {name}。', 'Could not open image “{name}”.'],
    mismatchedMapSize: ['底图的实际尺寸与 scene.json 不一致。', 'The basemap dimensions do not match scene.json.'],
    invalidScale: ['每像素米数需要大于 0，未知时请留空。', 'Enter a positive number of meters per pixel, or leave it blank if unknown.'],
    invalidNorth: ['正北偏角请填 0 至小于 360 的角度。', 'Enter a true north offset from 0 up to, but below, 360 degrees.'],
    overviewFailed: ['无法生成标注总览图。', 'Could not create the annotated overview.'],
    archiveTooLarge: ['资料包超过 512 MB，浏览器无法载入此包。', 'The package exceeds the 512 MB limit.'],
    unpackedTooLarge: ['解包后的图片与标注超过 512 MB。', 'Unpacked images and annotations exceed 512 MB.'],
    archiveFailed: ['ZIP 资料包无法读取。', 'Could not read the ZIP package.'],
    missingScene: ['资料包缺少 scene.json。', 'The package is missing scene.json.'],
    invalidScene: ['scene.json 无法解析。', 'Could not parse scene.json.'],
    unsupportedScene: ['请选择景区标注工作台导出的资料包（版本 1 或 2）。', 'Choose a package exported by this workbench (version 1 or 2).'],
    invalidMapSize: ['资料包未提供有效的底图尺寸。', 'The package does not contain valid basemap dimensions.'],
    missingImage: ['资料包缺少图片 {path}。', 'The package is missing image {path}.'],
    unknownPath: ['（路径未知）', '(unknown path)'],
    outOfBounds: ['资料包中有轮廓或线段的坐标超出底图。', 'An outline or line in the package extends beyond the basemap.'],
    invalidFeature: ['资料包中有无效类型或重复的要素 ID。', 'The package contains an invalid feature type or a duplicate feature ID.'],
  };

  function t(key, values = {}, locale = language) {
    const translations = strings[key];
    return translations[locale === 'en' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name) => {
      const value = values[name];
      return typeof value === 'function' ? value() : value;
    });
  }

  function apply(root) {
    for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
    for (const node of root.querySelectorAll('[data-i18n-label]')) node.setAttribute('aria-label', t(node.dataset.i18nLabel));
    for (const node of root.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
  }

  function toggle() {
    language = language === 'en' ? 'zh-Hans' : 'en';
    try { localStorage.setItem(preferenceKey, language); } catch {}
  }

  function localizedError(key, values) {
    return Object.assign(new Error(t(key, values)), { translation: { key, values } });
  }

  function describeError(error) {
    const message = error?.translation;
    return message ? t(message.key, message.values) : error?.message ?? String(error);
  }

  return { t, apply, toggle, localizedError, describeError, get current() { return language; } };
})();

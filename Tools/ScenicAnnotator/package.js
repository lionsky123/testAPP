'use strict';

const scenicPackage = (() => {
  const kinds = {
    boundary: { group: 'terrain', shape: 'polygon', color: '#f9d777' },
    water: { group: 'terrain', shape: 'polygon', color: '#70ddfc' },
    'terrain-island': { group: 'terrain', shape: 'polygon', color: '#b4ed91' },
    causeway: { group: 'terrain', shape: 'line', color: '#ffbe80' },
    path: { group: 'terrain', shape: 'line', color: '#f2abeb' },
    building: { group: 'landmark', shape: 'polygon', color: '#93f0bd' },
    bridge: { group: 'landmark', shape: 'polygon', color: '#87f0dc' },
    pagoda: { group: 'landmark', shape: 'polygon', color: '#b7d7ff' },
    island: { group: 'landmark', shape: 'polygon', color: '#c9e592' },
    area: { group: 'landmark', shape: 'polygon', color: '#dadd9c' },
    other: { group: 'landmark', shape: 'polygon', color: '#e1d7ff' },
  };
  const { t, localizedError } = scenicLanguage;
  const photoViews = new Set(['unknown', 'front', 'side', 'rear', 'aerial', 'detail', 'panorama']);
  const bridgeProfiles = new Set(['single-arch', 'multi-arch', 'flat']);
  const typesByExtension = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  };
  const imageName = /^images\/(?:base-map|references\/[a-zA-Z0-9_-]{1,80}\/[a-zA-Z0-9_-]{1,80})\.(?:jpg|jpeg|png|webp)$/;
  const maximumUnpackedBytes = 512 * 1024 * 1024;
  const defaultElevationSource = {
    dataset: 'Copernicus DEM GLO-30',
    catalogUrl: 'https://registry.opendata.aws/copernicus-dem/',
    format: 'GeoTIFF',
    nominalResolutionMeters: 30,
  };
  const positive = number => Number.isFinite(number) && number > 0 ? number : null;
  const string = value => typeof value === 'string' ? value : '';
  const areaName = value => string(value).trim().slice(0, 100);
  const rounded = value => Math.round(value * 100) / 100;
  const pointsForExport = points => points.map(point => point.map(rounded));

  function nameOf(feature, locale = scenicLanguage.current) {
    return feature.name.trim() || t('kind.' + feature.kind, {}, locale);
  }

  function makeManifest({ project, scenicAreaName, map, features, basemap }, files) {
    const basePath = 'images/base-map.' + map.extension;
    const location = areaName(scenicAreaName);
    files.set(basePath, map.file);
    const layers = [];
    const landmarks = [];
    const references = [];
    for (const feature of features) {
      const kind = kinds[feature.kind];
      const geometry = pointsForExport(feature.points);
      const record = {
        id: feature.id, name: nameOf(feature), type: feature.kind, notes: feature.notes.trim(),
        references: feature.references.map((reference, index) => {
          const path = 'images/references/' + feature.id + '/' + String(index + 1).padStart(2, '0') + '.' + reference.extension;
          const photo = { image: path, view: reference.view, note: reference.note.trim(), originalFileName: reference.file.name };
          files.set(path, reference.file);
          references.push({ label: recordLabel(feature), ...photo });
          return photo;
        }),
      };
      if (kind.group === 'terrain') {
        if (kind.shape === 'line') {
          record.centerline = geometry;
          record.widthPixels = feature.widthPixels;
        } else {
          record.outline = geometry;
        }
        if (feature.kind === 'water') record.surface = scenicWaterSurface.automatic(feature.surface);
        layers.push(record);
      } else {
        record.footprint = geometry;
        if (feature.kind === 'bridge') {
          record.model = {
            axis: feature.axis ? pointsForExport(feature.axis) : null,
            widthPixels: feature.widthPixels,
            heightMeters: feature.heightMeters,
            profile: feature.profile,
          };
        } else if (feature.heightMeters) {
          record.model = { heightMeters: feature.heightMeters };
        }
        landmarks.push(record);
      }
    }

    return {
      manifest: {
        schemaVersion: 2,
        project,
        ...(location ? { scenicArea: { name: location, elevationLookup: defaultElevationSource } } : {}),
        basemap: {
          image: basePath,
          annotatedImage: 'map-annotated.png',
          originalFileName: map.file.name,
          width: map.image.naturalWidth,
          height: map.image.naturalHeight,
          ...basemap,
        },
        coordinates: {
          unit: 'pixel', origin: 'top-left', x: 'right', y: 'down',
          outline: 'closed-polygon-without-repeated-last-point',
          footprint: 'closed-polygon-without-repeated-last-point',
          centerline: 'open-polyline',
        },
        layers,
        features: landmarks,
      },
      references,
    };
  }

  function recordLabel(feature) {
    return feature.id + ' · ' + nameOf(feature);
  }

  function aiInstructions(manifest, references, locale = scenicLanguage.current) {
    const wording = (chinese, english) => locale === 'en' ? english : chinese;
    const missing = manifest.features.filter(feature => !feature.references.length);
    const bridgesWithoutAxis = manifest.features.filter(feature => feature.type === 'bridge' && !feature.model?.axis);
    const elevationSource = manifest.scenicArea?.elevationLookup;
    const elevationLink = elevationSource ? '[' + elevationSource.dataset + '](' + elevationSource.catalogUrl + ')' : '';
    return [
      wording('# 景区三维沙盘建模资料', '# Scenic Area 3D Diorama Modeling Package'), '',
      wording(
        '先读取 scene.json 和 map-annotated.png。所有轮廓和线段均使用原始底图像素坐标，原点为左上角，X 向右、Y 向下。总览图上的显示比例可能不同。',
        'Start with `scene.json` and `map-annotated.png`. Outlines and lines use original basemap pixel coordinates. The origin is at the upper left, with X increasing to the right and Y increasing downwards. The overview image may be scaled.'
      ), '',
      ...(elevationSource ? [
        wording('## 景区位置与高程', '## Site Location and Elevation'), '',
        wording(
          '1. 根据 `scene.json` 的 `scenicArea.name` 查询景区位置。结合底图上的地标与岸线确认地点，再确定底图覆盖的地理范围。遇到同名景区或范围不明确时，先核实位置再取数。',
          '1. Look up the location in `scenicArea.name` in `scene.json`. Use landmarks and shorelines to confirm the site and identify the basemap extent. Resolve ambiguous names or extents before retrieving elevation data.'
        ),
        wording(
          '2. 获取覆盖该范围的数字高程数据。优先选用 ' + elevationLink + ' 的 ' + elevationSource.format + ' 高程栅格，按底图范围裁剪。',
          '2. Obtain digital elevation data for the site. Prefer the ' + elevationSource.format + ' raster from ' + elevationLink + ' and crop it to the basemap extent.'
        ),
        wording(
          '3. 对齐底图、标注与高程数据的坐标后，再用高程栅格生成地形。记录数据源、采样间距、垂直基准和配准方法。若无法取数或核实配准，仅使用相对地形并注明为估计。',
          '3. Align the basemap, annotations and elevation raster before generating the terrain. Record the source, sampling interval, vertical datum and alignment method. If the data or alignment cannot be verified, label relative terrain heights as estimates.'
        ),
        '',
      ] : []),
      wording('## 建模要求', '## Modeling Requirements'), '',
      wording(
        '1. 直接使用 layers 中已经标注的几何。boundary 定外框，water 定水面和岸线，terrain-island 定岛体。causeway 和 path 从 centerline 生成带状地面，可用 widthPixels 设置宽度。水域和岛体可属于同一位置，优先保留岛体。',
        '1. Use the annotated geometry in `layers`. `boundary` sets the perimeter, `water` defines the shoreline and surface, and `terrain-island` defines the island geometry. Build causeways and paths along their `centerline` with `widthPixels` where available. Keep islands visible where they overlap water.'
      ),
      wording(
        '2. 用 features 中的 footprint 放置景点。桥梁 model.axis 的两端确定走向和长度，widthPixels 确定宽度，profile 确定桥型。用相同的景点 ID 绑定场景对象、可点选标记和照片。',
        '2. Place landmarks using the `footprint` in `features`. Bridge `model.axis` endpoints define its direction and length, `widthPixels` gives its width, and `profile` gives its type. Use the same landmark ID for the scene object, selectable marker and photos.'
      ),
      wording(
        '3. water.surface.renderer 为 west-lake，表示采用西湖沙盘的默认水材质。使用叠加的波浪、随视角变化的反光和细碎浪尖，并让波浪在近岸减弱。kind 标记湖泊（lake）或河流（river）。水面仅覆盖标注范围，岛体保持可见。',
        '3. A `water` layer with `surface.renderer` set to `west-lake` uses the default West Lake water material. Layer the waves, add view-dependent reflections and small crests, and attenuate waves near the shore. `kind` identifies a lake or river. Clip the water to its annotated outline and keep islands visible.'
      ),
      wording(
        '4. 按景点 ID 读取参考图片及备注。保留可辨认的形体，按需加载照片。建筑高度缺失时可使用估计值，并在页面说明。',
        '4. Read reference photos and notes by landmark ID. Preserve recognizable forms and load photos on demand. Label approximate building heights in the viewer.'
      ),
      wording(
        '5. 如果 basemap.metersPerPixel 有值，可用它换算平面尺度。为空时使用相对比例。heightMeters 是已知真实高度。正北偏角为空时保留底图朝向。',
        '5. Use `basemap.metersPerPixel` to convert horizontal distances when available. Otherwise, keep the scale relative. `heightMeters` gives the known real-world height. Keep the basemap orientation if the true north offset is missing.'
      ),
      '',
      wording('## 地图要素', '## Map Features'), '',
      ...(manifest.layers.length
        ? manifest.layers.map(item => '- ' + item.id + ' · ' + t('kind.' + item.type, {}, locale) + ' · ' + item.name)
        : [wording('- 暂无地形或道路标注。', '- No terrain or road annotations.')]),
      '',
      wording('## 参考图片索引', '## Reference Photo Index'), '',
      ...(references.length
        ? references.map(photo => '- ' + photo.label + ' · ' + t('photo.' + photo.view, {}, locale) + ' · ' + photo.image + (photo.note ? ' · ' + photo.note : ''))
        : [wording('- 暂无参考图片。', '- No reference photos.')]),
      '',
      wording('## 待补资料', '## Missing Information'), '',
      ...(!manifest.scenicArea ? [wording('- 景区名称未填写。查找高程前，先核实景区位置和底图覆盖范围。',
        '- The scenic area has no name. Confirm its location and extent before retrieving elevation data.')] : []),
      ...(manifest.basemap.metersPerPixel === null ? [wording('- 底图比例尺未知。', '- Basemap scale is unknown.')] : []),
      ...bridgesWithoutAxis.map(feature => '- ' + feature.id + ' · ' + feature.name
        + wording(' 缺少桥轴线。', ' (bridge axis missing)')),
      ...missing.map(feature => '- ' + feature.id + ' · ' + feature.name
        + wording(' 缺少实景照片。', ' (reference photos missing)')),
      '',
    ].join('\n');
  }

  async function openArchive(file) {
    let unpackedBytes = 0;
    if (file.size > maximumUnpackedBytes) throw localizedError('archiveTooLarge');
    const encoded = new Uint8Array(await file.arrayBuffer());
    const files = await new Promise((resolve, reject) => {
      let overLimit = false;
      fflate.unzip(encoded, {
        filter(entry) {
          if (entry.name !== 'scene.json' && !imageName.test(entry.name)) return false;
          unpackedBytes += entry.originalSize;
          overLimit ||= unpackedBytes > maximumUnpackedBytes;
          return !overLimit;
        },
      }, (error, result) => {
        if (overLimit) reject(localizedError('unpackedTooLarge'));
        else if (error) reject(localizedError('archiveFailed'));
        else resolve(result);
      });
    });

    if (!files['scene.json']) throw localizedError('missingScene');
    let scene;
    try {
      scene = JSON.parse(new TextDecoder().decode(files['scene.json']));
    } catch {
      throw localizedError('invalidScene');
    }
    if (![1, 2].includes(scene?.schemaVersion) || !scene.basemap || !Array.isArray(scene.features)
      || (scene.schemaVersion === 2 && !Array.isArray(scene.layers))) {
      throw localizedError('unsupportedScene');
    }
    const { basemap } = scene;
    if (!Number.isInteger(basemap.width) || !Number.isInteger(basemap.height) || basemap.width < 1 || basemap.height < 1) {
      throw localizedError('invalidMapSize');
    }

    function imageAt(path, originalName) {
      const bytes = imageName.test(path) && files[path];
      if (!bytes?.length) throw localizedError('missingImage', { path: () => string(path) || t('unknownPath') });
      const name = string(originalName).split(/[\\/]/).at(-1) || path.split('/').at(-1);
      const type = typesByExtension[path.split('.').at(-1)];
      return new File([bytes], name, { type });
    }

    function pointsAt(points, minimum) {
      if (!Array.isArray(points) || points.length < minimum || points.some(point =>
        !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)
        || point[0] < 0 || point[0] > basemap.width || point[1] < 0 || point[1] > basemap.height)) {
        throw localizedError('outOfBounds');
      }
      return points;
    }

    const seen = new Set();
    function itemOf(record, group) {
      const specification = kinds[record?.type];
      if (!specification || specification.group !== group || !/^[a-zA-Z0-9_-]{1,80}$/.test(record.id || '') || seen.has(record.id)) {
        throw localizedError('invalidFeature');
      }
      seen.add(record.id);
      const isLine = specification.shape === 'line';
      const model = record.model ?? {};
      return {
        id: record.id,
        kind: record.type,
        name: string(record.name),
        notes: string(record.notes),
        points: pointsAt(isLine ? record.centerline : record.outline ?? record.footprint, isLine ? 2 : 3),
        widthPixels: positive(isLine ? record.widthPixels : model.widthPixels),
        heightMeters: positive(model.heightMeters),
        surface: record.type === 'water' ? scenicWaterSurface.automatic(record.surface) : null,
        axis: record.type === 'bridge' && Array.isArray(model.axis) && model.axis.length === 2 ? pointsAt(model.axis, 2) : null,
        profile: bridgeProfiles.has(model.profile) ? model.profile : null,
        references: (Array.isArray(record.references) ? record.references : []).map(photo => ({
          file: imageAt(photo?.image, photo?.originalFileName),
          note: string(photo?.note),
          view: photoViews.has(photo?.view) ? photo.view : 'unknown',
        })),
      };
    }

    const records = [
      ...(scene.schemaVersion === 2 ? scene.layers.map(layer => itemOf(layer, 'terrain')) : []),
      ...scene.features.map(feature => itemOf(feature, 'landmark')),
    ];
    const north = basemap.northDegreesClockwiseFromImageUp;
    const storedScale = positive(basemap.metersPerPixel);
    const reference = basemap.scaleReference;
    const validReference = storedScale && positive(reference?.distanceMeters) && reference?.points?.length === 2;
    return {
      file: imageAt(basemap.image, basemap.originalFileName),
      width: basemap.width,
      height: basemap.height,
      project: string(scene.project),
      scenicAreaName: areaName(scene.scenicArea?.name),
      source: string(basemap.source),
      scale: storedScale,
      north: Number.isFinite(north) && north >= 0 && north < 360 ? north : null,
      scaleReference: validReference ? { points: pointsAt(reference.points, 2), distanceMeters: reference.distanceMeters } : null,
      records,
    };
  }

  return { kinds, nameOf, makeManifest, aiInstructions, openArchive };
})();

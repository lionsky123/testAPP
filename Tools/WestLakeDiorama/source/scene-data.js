import packageScene from './scene.json';
import baseImage from './images/base-map.jpg';
import bridgeImage from './images/references/poi-001/01.jpg';
import scenicWaterSurface from '../../ScenicAnnotator/water-surface.js';

const sourceFeature = packageScene.features.find(feature => feature.id === 'poi-001');

// The map shows Bai Causeway running through the annotated bridge area.
const causewayGuide = [[402, 102], [457, 59]];
const [origin, destination] = causewayGuide;
const guide = [destination[0] - origin[0], destination[1] - origin[1]];
const cross = ([ax, ay], [bx, by]) => ax * by - ay * bx;
const crossings = [];
for (const [index, point] of sourceFeature.footprint.entries()) {
  const next = sourceFeature.footprint[(index + 1) % sourceFeature.footprint.length];
  const edge = [next[0] - point[0], next[1] - point[1]];
  const fromOrigin = [point[0] - origin[0], point[1] - origin[1]];
  const denominator = cross(guide, edge);
  if (Math.abs(denominator) < 1e-8) continue;
  const alongGuide = cross(fromOrigin, edge) / denominator;
  const alongEdge = cross(fromOrigin, guide) / denominator;
  if (alongGuide >= 0 && alongGuide <= 1 && alongEdge >= 0 && alongEdge <= 1) crossings.push(alongGuide);
}
crossings.sort((a, b) => a - b);
if (crossings.length < 2 || crossings.at(-1) - crossings[0] < 1e-6) {
  throw new Error('所标断桥范围与底图白堤中心线没有有效交点。');
}
const axis = [crossings[0], crossings.at(-1)].map(t => origin.map((value, i) => value + guide[i] * t));
const center = axis[0].map((value, i) => (value + axis[1][i]) / 2);
const lengthPixels = Math.hypot(axis[1][0] - axis[0][0], axis[1][1] - axis[0][1]);
const direction = guide.map(value => value / Math.hypot(...guide));

function bridgeOffset(along, across) {
  return [
    center[0] + direction[0] * along - direction[1] * across,
    center[1] + direction[1] * along + direction[0] * across,
  ];
}

export const basemap = { ...packageScene.basemap, sourceImage: baseImage };
export const bridge = {
  ...sourceFeature,
  name: '断桥',
  type: 'bridge',
  center,
  axis,
  referenceImage: bridgeImage,
  headingDegrees: Math.atan2(guide[1], guide[0]) * 180 / Math.PI,
  lengthPixels,
  // The photo provides relative proportions for a single stone arch and its curved deck.
  widthPixels: 7.4,
  archHalfSpanRatio: 0.069,
  archRiseRatio: 0.166,
  archSpringRatio: 0.021,
  deckRiseRatio: 0.115,
};

// Generalized outlines traced in the original map's pixel coordinates.
export const boundary = [
  [0, 211], [45, 189], [53, 169], [72, 157], [113, 147], [147, 156], [177, 157],
  [210, 156], [234, 142], [266, 117], [299, 101], [323, 92], [361, 68], [378, 61],
  [403, 63], [425, 55], [460, 42], [490, 30], [503, 66], [514, 110], [522, 137],
  [535, 172], [554, 190], [550, 205], [524, 217], [516, 237], [503, 250], [501, 275],
  [493, 303], [490, 327], [473, 354], [467, 387], [458, 420], [456, 459], [443, 482],
  [401, 484], [365, 489], [337, 504], [307, 517], [281, 522], [257, 541], [247, 565],
  [221, 549], [195, 530], [170, 514], [150, 486], [120, 466], [108, 440], [88, 415],
  [76, 388], [62, 371], [49, 338], [0, 330],
];

const fallbackLakes = [
  // Attach the cutout for the waterway to the bridge axis as its footprint changes.
  [bridgeOffset(-lengthPixels / 2, 4.5), bridgeOffset(-7.2, 4.5), bridgeOffset(-4.4, -21),
    bridgeOffset(4.4, -21), bridgeOffset(7.2, 4.5), bridgeOffset(lengthPixels / 2, 4.5),
    [449, 70], [482, 54], [491, 81], [497, 115], [506, 146], [521, 172],
    [538, 193], [521, 205], [499, 218], [491, 245], [483, 267], [476, 279], [478, 304],
    [470, 327], [449, 359], [447, 390], [437, 414], [434, 450], [436, 468], [417, 472],
    [410, 454], [397, 445], [374, 434], [359, 415], [347, 428], [350, 450], [363, 473],
    [339, 480], [320, 482], [310, 471], [300, 439], [287, 402], [276, 371], [265, 330],
    [251, 284], [242, 253], [235, 230], [225, 196], [243, 184], [259, 197], [279, 197],
    [303, 190], [320, 183], [340, 160], [359, 139], [378, 121], [400, 104]],
  [[240, 156], [265, 137], [298, 120], [330, 103], [358, 85], [383, 73], [407, 71],
    [404, 82], [385, 100], [360, 122], [338, 146], [318, 157], [297, 148],
    [276, 149], [256, 160], [243, 167]],
  [[150, 203], [174, 195], [197, 200], [219, 195], [230, 235], [243, 273], [250, 308],
    [263, 341], [271, 376], [278, 411], [289, 446], [300, 479], [283, 495], [270, 493],
    [258, 470], [249, 435], [229, 412], [234, 379], [224, 353], [215, 323], [196, 303],
    [177, 302], [162, 314], [148, 309], [157, 283], [154, 260], [159, 231]],
  [[79, 185], [109, 164], [130, 166], [144, 178], [138, 197], [123, 194], [110, 202],
    [96, 197], [81, 202]],
  [[71, 263], [90, 256], [114, 260], [128, 255], [141, 269], [132, 289], [113, 293],
    [119, 310], [100, 316], [89, 308], [75, 315], [65, 303]],
  [[78, 331], [99, 320], [115, 329], [132, 327], [130, 343], [116, 348], [109, 363],
    [94, 362], [92, 346], [80, 348]],
];

const suppliedWater = (packageScene.layers ?? []).filter(item => item.type === 'water' && item.outline?.length >= 3);
export const waterRegions = suppliedWater.length
  ? suppliedWater.map(item => ({ outline: item.outline, profile: scenicWaterSurface.normalize(item.surface) }))
  : fallbackLakes.map(outline => ({ outline, profile: scenicWaterSurface.automatic() }));
export const lakes = waterRegions.map(region => region.outline);

export const islands = [
  [[277, 244], [281, 239], [290, 238], [294, 244], [289, 250], [281, 250]],
  [[313, 245], [317, 237], [324, 236], [331, 242], [328, 252], [319, 254]],
  [[314, 345], [324, 331], [339, 328], [353, 335], [358, 346], [352, 359], [339, 368],
    [326, 368], [313, 358]],
];

export const paths = [
  { type: 'causeway', points: [[224, 188], [232, 227], [243, 260], [253, 299], [264, 340], [277, 382], [290, 424], [302, 460], [315, 482]] },
  { type: 'causeway', points: [[279, 193], [302, 186], [325, 173], [350, 151], [375, 127], origin, axis[0]] },
  { type: 'causeway', points: [axis[1], destination, [486, 43]] },
  { type: 'trail', points: [[139, 157], [141, 186], [145, 213], [146, 246], [149, 275],
    [144, 310], [141, 341], [153, 361], [169, 384], [192, 410], [215, 442], [235, 469], [255, 516]] },
  { type: 'trail', points: [[490, 45], [500, 81], [510, 118], [517, 147], [535, 182], [543, 196],
    [517, 210], [504, 225], [497, 250], [489, 271], [485, 303], [482, 327], [466, 352],
    [457, 385], [449, 416], [446, 452], [439, 474], [392, 478], [350, 483], [315, 496]] },
  { type: 'trail', points: [[225, 190], [243, 179], [262, 175], [285, 174], [310, 173], [328, 163]] },
];

export const mapLabels = [
  { name: '孤山', point: [286, 166] },
  { name: '苏堤', point: [264, 329] },
  { name: '小瀛洲', point: [335, 344] },
  { name: '西湖', point: [418, 253] },
];

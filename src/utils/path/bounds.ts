export {
  getContoursBoundingBox,
  getContoursBoundingBoxAndNodeCount,
  getContourBoundingBox,
  contoursHaveFiniteCoordinates,
  getSafeGlyphViewBox,
} from './boundsBbox';

export {
  sampleCubicBezier,
  sampleContourPoints,
  distToSegment,
  isPointInPolygon,
  isPointNearContour,
  getContourSignedArea,
  reverseContour,
  isPointInContour,
  getContourPolygon,
} from './boundsSampling';

export {
  isPrecomputedContourContained,
  getContourPrecompute,
  isContourContained,
  groupContoursWithHoles,
  groupContoursForRendering,
  normalizeGlyphContoursWinding,
} from './boundsTopology';

export type { ContourPrecompute, RenderGroup } from './boundsTopology';

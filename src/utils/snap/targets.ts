import { PathContour, SnapGuideLine, GridSettings } from '../../types';
import { getContoursBoundingBox } from '../pathUtils';
import { getContourPrecompute } from '../path/bounds';
import { MetricsTargets, CustomGuideTarget } from './types';

export type ContourBBox = ReturnType<typeof getContoursBoundingBox>;

/**
 * Precomputed bounding boxes for `otherContours`, shared by the horizontal
 * and vertical target builders within one snap call so each contour's box
 * is computed once instead of twice (L20g). The boxes come from the
 * object-keyed contour precompute cache, so unchanged contours cost a
 * WeakMap lookup instead of a full node walk with cubic extrema.
 */
export function buildContourBBoxCache(otherContours: PathContour[]): Map<PathContour, ContourBBox> {
  const cache = new Map<PathContour, ContourBBox>();
  for (const contour of otherContours) {
    cache.set(contour, getContourPrecompute(contour).bbox);
  }
  return cache;
}

function getCachedBBox(
  contour: PathContour,
  bboxCache?: Map<PathContour, ContourBBox>
): ContourBBox {
  const cached = bboxCache?.get(contour);
  return cached ?? getContoursBoundingBox([contour]);
}

export type SnapTarget = {
  position: number;
  name: string;
  type: SnapGuideLine['targetType'];
  color: string;
  priority: number;
};

/**
 * Same-contour node alignment targets (section 5 of the horizontal /
 * vertical target builders), extracted so a snap-target cache can
 * rebuild just this part per call: the node positions are the only
 * part of the target list that moves during a node drag, while the
 * metric / guide / other-contour targets stay identical for the whole
 * session. The builders below call these helpers, so the output is
 * unchanged.
 */
export function getSameContourNodeHTargets(
  currentContourNodes?: { id?: string; x: number; y: number }[],
  excludeNodeId?: string
): SnapTarget[] {
  const targets: SnapTarget[] = [];
  if (currentContourNodes && currentContourNodes.length > 0) {
    const seenPositions = new Set<number>();
    for (const node of currentContourNodes) {
      if (node.id && node.id === excludeNodeId) continue;
      const roundedY = Math.round(node.y);
      if (!seenPositions.has(roundedY)) {
        seenPositions.add(roundedY);
        targets.push({
          position: node.y,
          name: `同パス頂点 (Y: ${roundedY})`,
          type: 'node',
          color: '#06b6d4',
          priority: 8,
        });
      }
    }
  }
  return targets;
}

export function getSameContourNodeVTargets(
  currentContourNodes?: { id?: string; x: number; y: number }[],
  excludeNodeId?: string
): SnapTarget[] {
  const targets: SnapTarget[] = [];
  if (currentContourNodes && currentContourNodes.length > 0) {
    const seenPositions = new Set<number>();
    for (const node of currentContourNodes) {
      if (node.id && node.id === excludeNodeId) continue;
      const roundedX = Math.round(node.x);
      if (!seenPositions.has(roundedX)) {
        seenPositions.add(roundedX);
        targets.push({
          position: node.x,
          name: `同パス頂点 (X: ${roundedX})`,
          type: 'node',
          color: '#06b6d4',
          priority: 8,
        });
      }
    }
  }
  return targets;
}

/**
 * Build all potential horizontal snap target lines
 */
export function getHorizontalSnapTargets(
  metrics: MetricsTargets,
  otherContours: PathContour[],
  customGuides: CustomGuideTarget[] = [],
  gridSettings?: GridSettings,
  currentContourNodes?: { id?: string; x: number; y: number }[],
  excludeNodeId?: string,
  bboxCache?: Map<PathContour, ContourBBox>
): { position: number; name: string; type: SnapGuideLine['targetType']; color: string; priority: number }[] {
  const targets: { position: number; name: string; type: SnapGuideLine['targetType']; color: string; priority: number }[] = [];
  const upm = metrics.upm ?? 1000;
  // M3: metrics lines are only snap targets when they are drawn, i.e.
  // when showMetrics is ON (MetricsGuidesLayer returns null otherwise).
  const showMetrics = gridSettings?.showMetrics !== false;

  // 1. Baseline (Highest priority)
  if (showMetrics) {
    const baselineY = metrics.baseline ?? Math.round(upm * 0.8);
    targets.push({
      position: baselineY,
      name: `ベースライン (Y: ${Math.round(baselineY)})`,
      type: 'baseline',
      color: '#ef4444', // Red
      priority: 10,
    });

    // 2. Standard Font Metrics (Ascender, CapHeight, xHeight, Descender)
    if (metrics.ascender !== undefined) {
      targets.push({
        position: metrics.ascender,
        name: `アセンダー (Y: ${Math.round(metrics.ascender)})`,
        type: 'metric',
        color: '#3b82f6', // Blue
        priority: 9,
      });
    }

    if (metrics.capHeight !== undefined) {
      targets.push({
        position: metrics.capHeight,
        name: `キャップハイト (Y: ${Math.round(metrics.capHeight)})`,
        type: 'metric',
        color: '#3b82f6',
        priority: 8,
      });
    }

    if (metrics.xHeight !== undefined) {
      targets.push({
        position: metrics.xHeight,
        name: `エックスハイト (Y: ${Math.round(metrics.xHeight)})`,
        type: 'metric',
        color: '#3b82f6',
        priority: 7,
      });
    }

    if (metrics.descender !== undefined) {
      targets.push({
        position: metrics.descender,
        name: `ディセンダー (Y: ${Math.round(metrics.descender)})`,
        type: 'metric',
        color: '#ef4444',
        priority: 9,
      });
    }
  }

  // 3. EM frame edges (always drawn by the canvas background layer).
  // M3: the 9%/91% jizura frame targets were removed — no layer draws
  // those lines, so snapping to them was snapping to invisible lines.
  const half = upm / 2;
  const third1 = Number((upm / 3).toFixed(1));
  const third2 = Number(((upm * 2) / 3).toFixed(1));
  const quarter1 = upm / 4;
  const quarter3 = (upm * 3) / 4;
  const roundFrame = (v: number) => Math.round(v * 100) / 100;
  const kanjiRatio = metrics.kanjiFrameRatio ?? 0.85;
  const kanaRatio = metrics.kanaFrameRatio ?? 0.78;
  const bodyTop = roundFrame((upm * (1 - kanjiRatio)) / 2);
  const bodyBottom = roundFrame(bodyTop + upm * kanjiRatio);
  const kanaTop = roundFrame((upm * (1 - kanaRatio)) / 2);
  const kanaBottom = roundFrame(kanaTop + upm * kanaRatio);

  targets.push(
    { position: 0, name: 'ボディ枠上端 (Y: 0)', type: 'metric', color: '#10b981', priority: 8 },
    { position: upm, name: `ボディ枠下端 (Y: ${upm})`, type: 'metric', color: '#10b981', priority: 8 }
  );

  // 4. Horizontal Canvas Center (Y = upm / 2)
  // Only a snap target when a horizontal center line is actually drawn
  // (cross / tian / sixteen / mi Japanese guides). showVerticalCenter and
  // verticalGuide only draw vertical (X) lines.
  if (
    gridSettings?.japaneseGuide !== undefined &&
    ['cross', 'tian', 'sixteen', 'mi'].includes(gridSettings.japaneseGuide)
  ) {
    targets.push({
      position: half,
      name: `十字格中央ガイド (Y: ${half})`,
      type: 'center',
      color: '#06b6d4',
      priority: 8,
    });
  }

  // 5. Same-contour node alignment (水平整列)
  targets.push(...getSameContourNodeHTargets(currentContourNodes, excludeNodeId));

  // 6. Japanese Guide Frames (田字格、九宮格、漢字枠、仮名枠)
  if (gridSettings?.japaneseGuide === 'jiugong') {
    targets.push(
      { position: third1, name: `九宮格 (Y: ${Math.round(third1)})`, type: 'metric', color: '#0284c7', priority: 6 },
      { position: third2, name: `九宮格 (Y: ${Math.round(third2)})`, type: 'metric', color: '#0284c7', priority: 6 }
    );
  }
  if (gridSettings?.japaneseGuide === 'sixteen') {
    targets.push(
      { position: quarter1, name: `十六宮格 (Y: ${quarter1})`, type: 'metric', color: '#0284c7', priority: 6 },
      { position: quarter3, name: `十六宮格 (Y: ${quarter3})`, type: 'metric', color: '#0284c7', priority: 6 }
    );
  }
  if (gridSettings?.showBodyFrame !== false) {
    targets.push(
      { position: bodyTop, name: `漢字字面枠上端 (Y: ${bodyTop})`, type: 'metric', color: '#059669', priority: 6 },
      { position: bodyBottom, name: `漢字字面枠下端 (Y: ${bodyBottom})`, type: 'metric', color: '#059669', priority: 6 }
    );
  }
  if (gridSettings?.showKanaFrame !== false) {
    targets.push(
      { position: kanaTop, name: `仮名枠上端 (Y: ${kanaTop})`, type: 'metric', color: '#d97706', priority: 6 },
      { position: kanaBottom, name: `仮名枠下端 (Y: ${kanaBottom})`, type: 'metric', color: '#d97706', priority: 6 }
    );
  }

  // 7. Custom User Horizontal Guidelines
  for (const guide of customGuides) {
    if (guide.type === 'h') {
      targets.push({
        position: guide.position,
        name: `ガイド (Y: ${Math.round(guide.position)})`,
        type: 'custom',
        color: '#06b6d4',
        priority: 7,
      });
    }
  }

  // 8. Bounding boxes & nodes of other contours (deduplicated by exact quantized position)
  const seenContourPositions = new Map<number, number>();
  for (let i = 0; i < targets.length; i++) {
    const q = Math.round(targets[i].position * 100);
    const prev = seenContourPositions.get(q);
    if (prev === undefined || targets[i].priority > prev) {
      seenContourPositions.set(q, targets[i].priority);
    }
  }
  const pushContourTarget = (position: number, name: string, priority: number) => {
    const q = Math.round(position * 100);
    const prev = seenContourPositions.get(q);
    if (prev !== undefined && prev >= priority) return;
    seenContourPositions.set(q, priority);
    targets.push({
      position,
      name,
      type: 'contour',
      color: '#d946ef',
      priority,
    });
  };
  for (let i = 0; i < otherContours.length; i++) {
    const contour = otherContours[i];
    const bbox = getCachedBBox(contour, bboxCache);
    if (bbox.width > 0 || bbox.height > 0) {
      pushContourTarget(bbox.minY, `他パーツ上端 (Y: ${Math.round(bbox.minY)})`, 4);
      pushContourTarget(bbox.centerY, `他パーツ中央 (Y: ${Math.round(bbox.centerY)})`, 3);
      pushContourTarget(bbox.maxY, `他パーツ下端 (Y: ${Math.round(bbox.maxY)})`, 4);
    }
  }

  return targets;
}

/**
 * Build all potential vertical snap target lines
 */
export function getVerticalSnapTargets(
  metrics: MetricsTargets,
  otherContours: PathContour[],
  customGuides: CustomGuideTarget[] = [],
  gridSettings?: GridSettings,
  currentContourNodes?: { id?: string; x: number; y: number }[],
  excludeNodeId?: string,
  bboxCache?: Map<PathContour, ContourBBox>
): { position: number; name: string; type: SnapGuideLine['targetType']; color: string; priority: number }[] {
  const targets: { position: number; name: string; type: SnapGuideLine['targetType']; color: string; priority: number }[] = [];
  const upm = metrics.upm ?? 1000;
  const half = upm / 2;
  const third1 = Number((upm / 3).toFixed(1));
  const third2 = Number(((upm * 2) / 3).toFixed(1));
  const quarter1 = upm / 4;
  const quarter3 = (upm * 3) / 4;
  const roundFrame = (v: number) => Math.round(v * 100) / 100;
  const kanjiRatio = metrics.kanjiFrameRatio ?? 0.85;
  const kanaRatio = metrics.kanaFrameRatio ?? 0.78;
  const bodyLeft = roundFrame((upm * (1 - kanjiRatio)) / 2);
  const bodyRight = roundFrame(bodyLeft + upm * kanjiRatio);
  const kanaLeft = roundFrame((upm * (1 - kanaRatio)) / 2);
  const kanaRight = roundFrame(kanaLeft + upm * kanaRatio);
  // M3: metrics lines are only snap targets when they are drawn, i.e.
  // when showMetrics is ON (MetricsGuidesLayer returns null otherwise).
  const showMetrics = gridSettings?.showMetrics !== false;

  // 1. LSB (Left Side Bearing - Highest priority for X)
  if (showMetrics) {
    targets.push({
      position: metrics.lsb,
      name: `左余白 (LSB: ${Math.round(metrics.lsb)})`,
      type: 'lsb',
      color: '#10b981', // Bright emerald
      priority: 10,
    });

    // 2. RSB (Advance Width)
    targets.push({
      position: metrics.advanceWidth,
      name: `送り幅 (RSB: ${Math.round(metrics.advanceWidth)})`,
      type: 'rsb',
      color: '#10b981',
      priority: 9,
    });
  }

  // 3. EM frame edges (always drawn by the canvas background layer).
  // M3: the 9%/91% jizura frame targets were removed — no layer draws
  // those lines, so snapping to them was snapping to invisible lines.
  targets.push(
    { position: 0, name: 'ボディ枠左端 (X: 0)', type: 'metric', color: '#10b981', priority: 8 },
    { position: upm, name: `ボディ枠右端 (X: ${upm})`, type: 'metric', color: '#10b981', priority: 8 }
  );

  // 4. Canvas Center (十字格中央ガイド)
  // M3: only a snap target when the center line is shown. The center line
  // is drawn either by MetricsGuidesLayer (showVerticalCenter) or by
  // JapaneseGuidesLayer (cross/tian/sixteen/mi, or center/quarters/eighths
  // vertical guides), so any of those keeps the target.
  if (
    (showMetrics && gridSettings?.showVerticalCenter !== false) ||
    (gridSettings?.japaneseGuide !== undefined &&
      ['cross', 'tian', 'sixteen', 'mi'].includes(gridSettings.japaneseGuide)) ||
    (gridSettings?.verticalGuide !== undefined &&
      ['center', 'quarters', 'eighths'].includes(gridSettings.verticalGuide))
  ) {
    targets.push({
      position: half,
      name: `十字格中央ガイド (X: ${half})`,
      type: 'center',
      color: '#06b6d4',
      priority: 8,
    });
  }

  // 5. Same-contour node alignment (垂直整列)
  targets.push(...getSameContourNodeVTargets(currentContourNodes, excludeNodeId));

  // 6. Japanese Guide Frames (九宮格、十六宮格、縦分割ガイド、漢字枠、仮名枠)
  if (gridSettings?.japaneseGuide === 'jiugong' || gridSettings?.verticalGuide === 'thirds') {
    targets.push(
      { position: third1, name: `九宮格/3分割 (X: ${Math.round(third1)})`, type: 'metric', color: '#0284c7', priority: 6 },
      { position: third2, name: `九宮格/3分割 (X: ${Math.round(third2)})`, type: 'metric', color: '#0284c7', priority: 6 }
    );
  }
  if (
    gridSettings?.japaneseGuide === 'sixteen' ||
    gridSettings?.verticalGuide === 'quarters' ||
    gridSettings?.verticalGuide === 'eighths'
  ) {
    targets.push(
      { position: quarter1, name: `4分割 (X: ${quarter1})`, type: 'metric', color: '#0284c7', priority: 6 },
      { position: quarter3, name: `4分割 (X: ${quarter3})`, type: 'metric', color: '#0284c7', priority: 6 }
    );
  }
  if (gridSettings?.verticalGuide === 'eighths') {
    const e1 = Number((upm / 8).toFixed(1));
    const e3 = Number(((upm * 3) / 8).toFixed(1));
    const e5 = Number(((upm * 5) / 8).toFixed(1));
    const e7 = Number(((upm * 7) / 8).toFixed(1));
    targets.push(
      { position: e1, name: `8分割 (X: ${e1})`, type: 'metric', color: '#7c3aed', priority: 5 },
      { position: e3, name: `8分割 (X: ${e3})`, type: 'metric', color: '#7c3aed', priority: 5 },
      { position: e5, name: `8分割 (X: ${e5})`, type: 'metric', color: '#7c3aed', priority: 5 },
      { position: e7, name: `8分割 (X: ${e7})`, type: 'metric', color: '#7c3aed', priority: 5 }
    );
  }
  if (gridSettings?.showBodyFrame !== false) {
    targets.push(
      { position: bodyLeft, name: `漢字字面枠左端 (X: ${bodyLeft})`, type: 'metric', color: '#059669', priority: 6 },
      { position: bodyRight, name: `漢字字面枠右端 (X: ${bodyRight})`, type: 'metric', color: '#059669', priority: 6 }
    );
  }
  if (gridSettings?.showKanaFrame !== false) {
    targets.push(
      { position: kanaLeft, name: `仮名枠左端 (X: ${kanaLeft})`, type: 'metric', color: '#d97706', priority: 6 },
      { position: kanaRight, name: `仮名枠右端 (X: ${kanaRight})`, type: 'metric', color: '#d97706', priority: 6 }
    );
  }

  // 5. Custom User Vertical Guidelines
  for (const guide of customGuides) {
    if (guide.type === 'v') {
      targets.push({
        position: guide.position,
        name: `ガイド (X: ${Math.round(guide.position)})`,
        type: 'custom',
        color: '#06b6d4',
        priority: 7,
      });
    }
  }

  // 6. Bounding boxes of other contours (deduplicated by exact quantized position)
  const seenContourPositions = new Map<number, number>();
  for (let i = 0; i < targets.length; i++) {
    const q = Math.round(targets[i].position * 100);
    const prev = seenContourPositions.get(q);
    if (prev === undefined || targets[i].priority > prev) {
      seenContourPositions.set(q, targets[i].priority);
    }
  }
  const pushContourTarget = (position: number, name: string, priority: number) => {
    const q = Math.round(position * 100);
    const prev = seenContourPositions.get(q);
    if (prev !== undefined && prev >= priority) return;
    seenContourPositions.set(q, priority);
    targets.push({
      position,
      name,
      type: 'contour',
      color: '#d946ef',
      priority,
    });
  };
  for (let i = 0; i < otherContours.length; i++) {
    const contour = otherContours[i];
    const bbox = getCachedBBox(contour, bboxCache);
    if (bbox.width > 0 || bbox.height > 0) {
      pushContourTarget(bbox.minX, `他パーツ左端 (X: ${Math.round(bbox.minX)})`, 4);
      pushContourTarget(bbox.centerX, `他パーツ中央 (X: ${Math.round(bbox.centerX)})`, 3);
      pushContourTarget(bbox.maxX, `他パーツ右端 (X: ${Math.round(bbox.maxX)})`, 4);
    }
  }

  return targets;
}

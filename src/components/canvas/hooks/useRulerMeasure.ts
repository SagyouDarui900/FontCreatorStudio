import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Point, PathContour, GridSettings, SnapGuideLine, CustomGuideline, SnapMetrics, RulerMeasurement } from '../../../types';
import { snapSinglePoint, getSnapThreshold } from '../../../utils/snap';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import {
  RULER_MIN_MEASUREMENT,
  classifyRulerDirection,
} from '../../../utils/gridGuideHelpers';
import { generateId } from '../../../utils/path';
import { MAX_CUSTOM_GUIDELINES } from '../../../utils/customGuidelinesStore';

interface UseRulerMeasureOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  setCustomGuidelines: React.Dispatch<React.SetStateAction<CustomGuideline[]>>;
  gridSettings: GridSettings;
  zoom: number;
  upm?: number;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

const GUIDE_MIN = -300;
function clampGuideCoord(val: number, upm: number): number {
  return Math.max(GUIDE_MIN, Math.min(upm + 300, Math.round(val)));
}

export function useRulerMeasure({
  contours,
  contoursRef,
  snapMetrics,
  customGuidelines,
  setCustomGuidelines,
  gridSettings,
  zoom,
  upm = 1000,
  setActiveSnapGuides,
  showCanvasToast,
}: UseRulerMeasureOptions) {
  const [rulerMeasurement, setRulerMeasurement] = useState<RulerMeasurement | null>(null);
  const rulerMeasurementRef = useRef<RulerMeasurement | null>(null);

  // snapThresholdPx is read through a ref so the pointer callbacks always
  // see the current value without re-creating them on every change.
  const { preferences } = useUserPreferences();
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  useEffect(() => {
    rulerMeasurementRef.current = rulerMeasurement;
  }, [rulerMeasurement]);

  const rulerMoveRafRef = useRef<number | null>(null);
  const pendingSnapGuidesRef = useRef<SnapGuideLine[] | null>(null);
  useEffect(() => {
    return () => {
      if (rulerMoveRafRef.current !== null) {
        cancelAnimationFrame(rulerMoveRafRef.current);
        rulerMoveRafRef.current = null;
      }
    };
  }, []);

  const [brushStraightMode, setBrushStraightMode] = useState<boolean>(false);

  const handleRulerPointerDown = useCallback(
    (pos: Point, e: React.PointerEvent) => {
      if (rulerMoveRafRef.current !== null) {
        cancelAnimationFrame(rulerMoveRafRef.current);
        rulerMoveRafRef.current = null;
      }
      pendingSnapGuidesRef.current = null;
      const liveContours = contoursRef?.current || contours;
      let startPos = pos;
      if (!e.altKey && (gridSettings.snapToGuides === true || gridSettings.snapToGrid)) {
        const snapRes = snapSinglePoint(
          pos,
          liveContours,
          snapMetrics,
          customGuidelines,
          getSnapThreshold(zoom, preferencesRef.current.snapThresholdPx),
          gridSettings
        );
        startPos = snapRes.point;
        setActiveSnapGuides(snapRes.activeGuides);
      }
      const nextMeasurement: RulerMeasurement = {
        start: startPos,
        end: startPos,
        active: true,
      };
      rulerMeasurementRef.current = nextMeasurement;
      setRulerMeasurement(nextMeasurement);
      return true;
    },
    [contours, contoursRef, customGuidelines, gridSettings, setActiveSnapGuides, snapMetrics, zoom]
  );

  const handleRulerPointerMove = useCallback(
    (pos: Point, e: React.PointerEvent) => {
      const current = rulerMeasurementRef.current;
      if (!current || !current.active) return false;

      const liveContours = contoursRef?.current || contours;
      let endX = pos.x;
      let endY = pos.y;
      let nextGuides: SnapGuideLine[] = [];

      if (!e.altKey && (gridSettings.snapToGuides === true || gridSettings.snapToGrid)) {
        const snapRes = snapSinglePoint(
          pos,
          liveContours,
          snapMetrics,
          customGuidelines,
          getSnapThreshold(zoom, preferencesRef.current.snapThresholdPx),
          gridSettings
        );
        endX = snapRes.point.x;
        endY = snapRes.point.y;
        nextGuides = snapRes.activeGuides;
      }

      if (e.shiftKey) {
        const dx = endX - current.start.x;
        const dy = endY - current.start.y;
        const angle = Math.atan2(dy, dx);
        const snapStep = (15 * Math.PI) / 180;
        const snapAngle = Math.round(angle / snapStep) * snapStep;
        const dist = Math.hypot(dx, dy);
        endX = Math.round(current.start.x + Math.cos(snapAngle) * dist);
        endY = Math.round(current.start.y + Math.sin(snapAngle) * dist);
        // M14: the end point no longer sits on the snapped guide, so the
        // guide-snap display must not stay visible.
        nextGuides = [];
      }

      const nextMeasurement: RulerMeasurement = {
        ...current,
        end: { x: endX, y: endY },
      };
      rulerMeasurementRef.current = nextMeasurement;
      pendingSnapGuidesRef.current = nextGuides;
      if (rulerMoveRafRef.current === null) {
        rulerMoveRafRef.current = requestAnimationFrame(() => {
          rulerMoveRafRef.current = null;
          if (rulerMeasurementRef.current) {
            setRulerMeasurement(rulerMeasurementRef.current);
          }
          if (pendingSnapGuidesRef.current !== null) {
            setActiveSnapGuides(pendingSnapGuidesRef.current);
            pendingSnapGuidesRef.current = null;
          }
        });
      }
      return true;
    },
    [contours, contoursRef, customGuidelines, gridSettings, setActiveSnapGuides, snapMetrics, zoom]
  );

  const handleRulerPointerUp = useCallback((_e?: React.PointerEvent) => {
    if (rulerMoveRafRef.current !== null) {
      cancelAnimationFrame(rulerMoveRafRef.current);
      rulerMoveRafRef.current = null;
    }
    pendingSnapGuidesRef.current = null;
    const current = rulerMeasurementRef.current;
    if (!current || !current.active) return false;

    const dist = Math.hypot(
      current.end.x - current.start.x,
      current.end.y - current.start.y
    );
    if (dist < RULER_MIN_MEASUREMENT) {
      rulerMeasurementRef.current = null;
      setRulerMeasurement(null);
      setActiveSnapGuides([]);
      return true;
    }

    const nextMeasurement: RulerMeasurement = {
      ...current,
      active: false,
    };
    rulerMeasurementRef.current = nextMeasurement;
    setRulerMeasurement(nextMeasurement);
    setActiveSnapGuides([]);
    return true;
  }, [setActiveSnapGuides]);

  const handleCreateGuidelineFromRuler = useCallback(
    (guideType: 'h' | 'v' | 'diagonal' | 'auto' = 'auto') => {
      if (rulerMoveRafRef.current !== null) {
        cancelAnimationFrame(rulerMoveRafRef.current);
        rulerMoveRafRef.current = null;
      }
      pendingSnapGuidesRef.current = null;
      const current = rulerMeasurementRef.current;
      if (!current) return;
      // L1: refuse the addition before the success toast below runs.
      // The guidelines hook also caps the list, but without this check
      // the toast would claim the guide was created when it was not.
      if (customGuidelines.length >= MAX_CUSTOM_GUIDELINES) {
        showCanvasToast(
          `ガイド線は最大${MAX_CUSTOM_GUIDELINES}本までです`,
          'これ以上追加できません'
        );
        return;
      }
      const { start, end } = current;
      const dx = end.x - start.x;
      const dy = end.y - start.y;

      // M21: horizontal/vertical by angle (within 5 degrees of an axis),
      // not by a 2 font-unit delta.
      const direction = guideType === 'auto' ? classifyRulerDirection(dx, dy) : guideType;
      const finalType: 'h' | 'v' | 'diagonal' = direction;

      if (finalType === 'diagonal') {
        const len = Math.hypot(dx, dy);
        if (len < RULER_MIN_MEASUREMENT) {
          showCanvasToast('長さが短すぎるため斜めガイド線を作成できません');
          return;
        }
        const angle = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
        const newGuide: CustomGuideline = {
          id: generateId(),
          type: 'diagonal',
          position: 0,
          p1: { x: clampGuideCoord(start.x, upm), y: clampGuideCoord(start.y, upm) },
          p2: { x: clampGuideCoord(end.x, upm), y: clampGuideCoord(end.y, upm) },
          angle: angle,
          label: `斜め (${angle}°)`,
        };
        setCustomGuidelines((prev) => [...prev, newGuide]);
        rulerMeasurementRef.current = null;
        setRulerMeasurement(null);
        showCanvasToast(
          '斜めガイド線を作成しました',
          `角度: ${angle}° / 長さ: ${Math.round(len)} unit`
        );
      } else {
        const isHorizontal = finalType === 'h';
        // M21: an orthogonal guide sits at the measurement start, not at
        // the midpoint of the (slightly tilted) drag.
        const newGuide: CustomGuideline = {
          id: generateId(),
          type: isHorizontal ? 'h' : 'v',
          position: clampGuideCoord(isHorizontal ? start.y : start.x, upm),
        };
        setCustomGuidelines((prev) => [...prev, newGuide]);
        rulerMeasurementRef.current = null;
        setRulerMeasurement(null);
        showCanvasToast(
          isHorizontal ? '水平ガイド線を作成しました' : '垂直ガイド線を作成しました',
          `位置: ${newGuide.position} unit`
        );
      }
    },
    [customGuidelines.length, setCustomGuidelines, showCanvasToast, upm]
  );

  return {
    rulerMeasurement,
    setRulerMeasurement,
    brushStraightMode,
    setBrushStraightMode,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleCreateGuidelineFromRuler,
  };
}

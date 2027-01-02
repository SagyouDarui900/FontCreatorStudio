/**
 * Utility functions for stylus hardware calibration and mouse/touch EMA speed-to-pressure dynamics.
 */

/**
 * Calibrate hardware stylus pressure to a comfortable, expressive 0.04 - 1.0 dynamic range.
 * Denominator 0.97 is a design value: (rawP - 0.03) / 0.97 maps raw 1.0 to
 * 1.0, so strong pressure up to 1.0 stays distinguishable instead of
 * saturating at 1.0 above raw 0.68 (as the old 0.65 denominator did).
 */
export function calibrateStylusPressure(rawP: number): number {
  if (!Number.isFinite(rawP) || rawP <= 0) return 0.04;
  return Math.max(0.04, Math.min(1.0, (rawP - 0.03) / 0.97));
}

/**
 * Resolve a consistent monotonic timestamp (ms) from a pointer event,
 * falling back to performance.now() before Date.now() so pointerdown and
 * coalesced pointermove events never mix epoch and high-res clocks.
 */
export function getBrushEventTimeStamp(timeStamp?: number): number {
  if (typeof timeStamp === 'number' && Number.isFinite(timeStamp) && timeStamp > 0) {
    return timeStamp;
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function speedToMousePressure(smoothSpeed: number): number {
  return Math.max(0.42, Math.min(0.64, 0.55 - (smoothSpeed - 0.5) * 0.08));
}

/**
 * Calculate dynamic pseudo-pressure for mouse/touch inputs based on gesture velocity EMA.
 * Uses a time-constant EMA so high-polling-rate mice (250-1000Hz) and 60Hz mice produce
 * matching velocity smoothing without coalesced dt clamping distortion.
 */
export function computeMouseSpeedPressure(
  dt: number,
  ds: number,
  currentSmoothSpeed: number
): { smoothSpeed: number; rawPressure: number } {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(ds)) {
    return {
      smoothSpeed: currentSmoothSpeed,
      rawPressure: speedToMousePressure(currentSmoothSpeed),
    };
  }
  const safeDt = Math.max(2, dt);
  const instantSpeed = Math.min(3.0, Math.max(0, ds) / safeDt);
  const alpha = 1 - Math.exp(-Math.min(dt, 80) / 98);
  const smoothSpeed = currentSmoothSpeed * (1 - alpha) + instantSpeed * alpha;
  const rawPressure = speedToMousePressure(smoothSpeed);
  return { smoothSpeed, rawPressure };
}

/**
 * Blend instantaneous pressure with prior sample for smooth transition without pulsation.
 * Pen: high responsiveness (88% new, 12% prior).
 * Mouse/touch: high dampening (25% new, 75% prior) to prevent staircase jitter.
 */
export function blendStrokePressure(
  pointerType: string | undefined,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off',
  rawPres: number,
  lastPressure?: number
): number {
  if (pressureSensitivity === 'off') {
    return 0.5;
  }
  if (lastPressure === undefined || typeof lastPressure !== 'number') {
    return rawPres;
  }
  if (pointerType === 'pen') {
    return lastPressure * 0.12 + rawPres * 0.88;
  }
  return lastPressure * 0.75 + rawPres * 0.25;
}

/**
 * Whether a non-stylus pointer event carries an explicit, trustworthy pressure value.
 * Touch events are excluded because mobile browsers derive PointerEvent.pressure
 * from noisy/quantized capacitive contact area and often jump between 0.5 and extremes.
 */
export function isRawNonStylusPressure(
  pointerType: string | undefined,
  pressure: unknown
): pressure is number {
  if (pointerType === 'touch') return false;
  return (
    typeof pressure === 'number' &&
    Number.isFinite(pressure) &&
    pressure > 0 &&
    pressure !== 0.5 &&
    pressure < 0.999
  );
}


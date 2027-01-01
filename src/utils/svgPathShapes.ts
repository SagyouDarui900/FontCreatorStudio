import { PathContour } from '../types';
import { generateId } from './pathUtils';

export function createRectContourDirect(
  x: number,
  y: number,
  w: number,
  h: number,
  rx = 0,
  ry = 0
): PathContour {
  if (rx <= 0 || ry <= 0) {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x, y, type: 'corner' },
        { id: generateId(), x: x + w, y, type: 'corner' },
        { id: generateId(), x: x + w, y: y + h, type: 'corner' },
        { id: generateId(), x, y: y + h, type: 'corner' },
      ],
    };
  }
  const k = 0.5522847498;
  const kx = rx * k;
  const ky = ry * k;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: x + rx,
        y,
        type: 'corner',
        handleIn: { x: x + rx - kx, y },
      },
      {
        id: generateId(),
        x: x + w - rx,
        y,
        type: 'corner',
        handleOut: { x: x + w - rx + kx, y },
      },
      {
        id: generateId(),
        x: x + w,
        y: y + ry,
        type: 'corner',
        handleIn: { x: x + w, y: y + ry - ky },
      },
      {
        id: generateId(),
        x: x + w,
        y: y + h - ry,
        type: 'corner',
        handleOut: { x: x + w, y: y + h - ry + ky },
      },
      {
        id: generateId(),
        x: x + w - rx,
        y: y + h,
        type: 'corner',
        handleIn: { x: x + w - rx + kx, y: y + h },
      },
      {
        id: generateId(),
        x: x + rx,
        y: y + h,
        type: 'corner',
        handleOut: { x: x + rx - kx, y: y + h },
      },
      {
        id: generateId(),
        x,
        y: y + h - ry,
        type: 'corner',
        handleIn: { x, y: y + h - ry + ky },
      },
      {
        id: generateId(),
        x,
        y: y + ry,
        type: 'corner',
        handleOut: { x, y: y + ry - ky },
      },
    ],
  };
}

export function createEllipseContourDirect(cx: number, cy: number, rx: number, ry: number): PathContour {
  const kx = rx * 0.5522847498;
  const ky = ry * 0.5522847498;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: cx,
        y: cy - ry,
        type: 'smooth',
        handleIn: { x: cx - kx, y: cy - ry },
        handleOut: { x: cx + kx, y: cy - ry },
      },
      {
        id: generateId(),
        x: cx + rx,
        y: cy,
        type: 'smooth',
        handleIn: { x: cx + rx, y: cy - ky },
        handleOut: { x: cx + rx, y: cy + ky },
      },
      {
        id: generateId(),
        x: cx,
        y: cy + ry,
        type: 'smooth',
        handleIn: { x: cx + kx, y: cy + ry },
        handleOut: { x: cx - kx, y: cy + ry },
      },
      {
        id: generateId(),
        x: cx - rx,
        y: cy,
        type: 'smooth',
        handleIn: { x: cx - rx, y: cy + ky },
        handleOut: { x: cx - rx, y: cy - ky },
      },
    ],
  };
}

export const safeCodePointChar = (cp: number, fallback: string = 'A'): string =>
  Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : fallback;

export function shiftPixelGrid(
  src: Uint8Array,
  gridWidth: number,
  gridHeight: number,
  dx: number,
  dy: number
): Uint8Array {
  const next = new Uint8Array(gridWidth * gridHeight);
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < gridWidth && ny >= 0 && ny < gridHeight) {
        next[ny * gridWidth + nx] = src[y * gridWidth + x];
      }
    }
  }
  return next;
}

export function invertPixelGrid(src: Uint8Array, gridWidth: number, gridHeight: number): Uint8Array {
  const next = new Uint8Array(gridWidth * gridHeight);
  for (let i = 0; i < src.length; i++) {
    next[i] = src[i] === 1 ? 0 : 1;
  }
  return next;
}

export function flipHorizontalPixelGrid(
  src: Uint8Array,
  gridWidth: number,
  gridHeight: number
): Uint8Array {
  const next = new Uint8Array(gridWidth * gridHeight);
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      next[y * gridWidth + (gridWidth - 1 - x)] = src[y * gridWidth + x];
    }
  }
  return next;
}

export function flipVerticalPixelGrid(
  src: Uint8Array,
  gridWidth: number,
  gridHeight: number
): Uint8Array {
  const next = new Uint8Array(gridWidth * gridHeight);
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      next[(gridHeight - 1 - y) * gridWidth + x] = src[y * gridWidth + x];
    }
  }
  return next;
}

export function rotate90PixelGrid(
  src: Uint8Array,
  gridWidth: number,
  gridHeight: number
): Uint8Array {
  const next = new Uint8Array(gridWidth * gridHeight);
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      next[x * gridWidth + (gridHeight - 1 - y)] = src[y * gridWidth + x];
    }
  }
  return next;
}

export function addOutlinePixelGrid(
  src: Uint8Array,
  gridWidth: number,
  gridHeight: number
): Uint8Array {
  const next = new Uint8Array(src);
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      if (src[y * gridWidth + x] === 1) {
        const neighbors = [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
          [x + 1, y + 1],
          [x - 1, y + 1],
          [x + 1, y - 1],
          [x - 1, y - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx >= 0 && nx < gridWidth && ny >= 0 && ny < gridHeight) {
            next[ny * gridWidth + nx] = 1;
          }
        }
      }
    }
  }
  return next;
}

export function addShadowPixelGrid(
  src: Uint8Array,
  gridWidth: number,
  gridHeight: number
): Uint8Array {
  const next = new Uint8Array(src);
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      if (src[y * gridWidth + x] === 1) {
        const nx = x + 1;
        const ny = y + 1;
        if (nx < gridWidth && ny < gridHeight) {
          next[ny * gridWidth + nx] = 1;
        }
      }
    }
  }
  return next;
}

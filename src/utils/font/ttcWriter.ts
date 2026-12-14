import { FontProject } from '../../types';
import { compileFont } from './compilerCore';

/**
 * Build a TrueType Collection (.ttc) binary buffer containing multiple compiled font buffers.
 */
export async function compileTtcBuffer(projects: FontProject[]): Promise<ArrayBuffer> {
  if (!projects || projects.length === 0) {
    throw new Error('TTCコレクションに含めるフォントプロジェクトがありません');
  }

  const compiledBuffers: ArrayBuffer[] = [];
  for (const proj of projects) {
    const res = compileFont(proj, { format: 'ttf', skipBlobUrl: true });
    compiledBuffers.push(res.buffer);
  }

  const numFonts = compiledBuffers.length;
  const headerSize = 12 + numFonts * 4;
  
  let totalSize = headerSize;
  const tableDirOffsets: number[] = [];

  for (const buf of compiledBuffers) {
    tableDirOffsets.push(totalSize);
    totalSize += buf.byteLength;
  }

  const ttcBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(ttcBuffer);
  const outBytes = new Uint8Array(ttcBuffer);

  // 'ttcf' tag
  outBytes[0] = 0x74; // 't'
  outBytes[1] = 0x74; // 't'
  outBytes[2] = 0x63; // 'c'
  outBytes[3] = 0x66; // 'f'

  // majorVersion = 1, minorVersion = 0
  view.setUint16(4, 1, false);
  view.setUint16(6, 0, false);
  view.setUint32(8, numFonts, false);

  for (let i = 0; i < numFonts; i++) {
    view.setUint32(12 + i * 4, tableDirOffsets[i], false);
    outBytes.set(new Uint8Array(compiledBuffers[i]), tableDirOffsets[i]);
  }

  return ttcBuffer;
}

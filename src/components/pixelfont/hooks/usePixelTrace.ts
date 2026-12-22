import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GlyphData } from '../../../types';
import { fitRectWithAspect } from '../../../utils/pixelFontUtils';

const MAX_PIXEL_TRACE_FILE_BYTES = 15 * 1024 * 1024;

interface UsePixelTraceProps {
  currentGlyph: GlyphData;
  gridWidth: number;
  gridHeight: number;
  pushHistory: (nextGrid: Uint8Array) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function usePixelTrace({
  currentGlyph,
  gridWidth,
  gridHeight,
  pushHistory,
  onShowToast,
}: UsePixelTraceProps) {
  const [showTrace, setShowTrace] = useState<boolean>(false);
  const [showTracePanel, setShowTracePanel] = useState<boolean>(false);
  const [traceSource, setTraceSource] = useState<'font' | 'image'>('font');
  const [traceChar, setTraceChar] = useState<string>('');
  const [traceFontFamily, setTraceFontFamily] = useState<string>('sans-serif');
  const [traceOpacity, setTraceOpacity] = useState<number>(35);
  const [traceScale, setTraceScale] = useState<number>(100);
  const [traceOffsetX, setTraceOffsetX] = useState<number>(0);
  const [traceOffsetY, setTraceOffsetY] = useState<number>(0);
  const [traceThreshold, setTraceThreshold] = useState<number>(128);
  const [traceImageSrc, setTraceImageSrc] = useState<string | null>(null);
  const [traceImageVersion, setTraceImageVersion] = useState<number>(0);
  const traceImageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageLoadRequestIdRef = useRef<number>(0);

  useEffect(() => {
    if (currentGlyph.char) {
      setTraceChar(currentGlyph.char);
    }
  }, [currentGlyph.char]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_PIXEL_TRACE_FILE_BYTES) {
      onShowToast('画像サイズが大きすぎます（15MB以下を選択してください）', 'error');
      return;
    }

    const requestId = ++imageLoadRequestIdRef.current;
    const reader = new FileReader();
    reader.onerror = () => {
      if (requestId !== imageLoadRequestIdRef.current) return;
      onShowToast('下絵画像ファイルの読み込みに失敗しました', 'error');
    };
    reader.onload = (event) => {
      if (requestId !== imageLoadRequestIdRef.current) return;
      const src = event.target?.result;
      if (typeof src !== 'string') {
        onShowToast('下絵画像データを読み取れませんでした', 'error');
        return;
      }

      const img = new Image();
      img.onload = () => {
        if (requestId !== imageLoadRequestIdRef.current) return;
        traceImageRef.current = img;
        setTraceImageSrc(src);
        setTraceSource('image');
        setShowTrace(true);
        setTraceImageVersion((v) => v + 1);
        onShowToast('下絵画像を読み込みました', 'success');
      };
      img.onerror = () => {
        if (requestId !== imageLoadRequestIdRef.current) return;
        traceImageRef.current = null;
        onShowToast('画像をデコードできませんでした。別の画像ファイルをお試しください', 'error');
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const clearTraceImage = useCallback(() => {
    imageLoadRequestIdRef.current++;
    traceImageRef.current = null;
    setTraceImageSrc(null);
    setTraceImageVersion((v) => v + 1);
  }, []);

  const handleAutoBinarizeTrace = useCallback(() => {
    if (traceSource === 'image' && !traceImageRef.current) {
      onShowToast('先に下絵画像ファイルを選択してください', 'warning');
      return;
    }

    const offCanvas = document.createElement('canvas');
    offCanvas.width = gridWidth;
    offCanvas.height = gridHeight;
    const offCtx = offCanvas.getContext('2d');
    if (!offCtx) return;

    offCtx.clearRect(0, 0, gridWidth, gridHeight);
    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, gridWidth, gridHeight);

    if (traceSource === 'image' && traceImageRef.current) {
      const img = traceImageRef.current;
      const rect = fitRectWithAspect(
        gridWidth,
        gridHeight,
        img.naturalWidth || img.width || gridWidth,
        img.naturalHeight || img.height || gridHeight,
        traceScale / 100
      );
      const dx = rect.x + traceOffsetX;
      const dy = rect.y + traceOffsetY;
      offCtx.drawImage(img, dx, dy, rect.w, rect.h);
    } else {
      const charToDraw = traceChar || currentGlyph.char || 'A';
      const scale = traceScale / 100;
      const fontSize = Math.round(gridHeight * 0.82 * scale);
      offCtx.font = `bold ${fontSize}px ${traceFontFamily}`;
      offCtx.textAlign = 'center';
      offCtx.textBaseline = 'middle';
      offCtx.fillStyle = '#000000';
      offCtx.fillText(charToDraw, gridWidth / 2 + traceOffsetX, gridHeight / 2 + traceOffsetY);
    }

    const imgData = offCtx.getImageData(0, 0, gridWidth, gridHeight);
    const next = new Uint8Array(gridWidth * gridHeight);

    for (let i = 0; i < gridWidth * gridHeight; i++) {
      const r = imgData.data[i * 4];
      const g = imgData.data[i * 4 + 1];
      const b = imgData.data[i * 4 + 2];
      const a = imgData.data[i * 4 + 3];

      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) * (a / 255);
      next[i] = luminance <= traceThreshold ? 1 : 0;
    }

    pushHistory(next);
    onShowToast('下絵からドット絵を自動抽出しました', 'success');
  }, [
    gridWidth,
    gridHeight,
    traceSource,
    traceScale,
    traceOffsetX,
    traceOffsetY,
    traceChar,
    currentGlyph.char,
    traceFontFamily,
    traceThreshold,
    pushHistory,
    onShowToast,
  ]);

  return {
    showTrace,
    setShowTrace,
    showTracePanel,
    setShowTracePanel,
    traceSource,
    setTraceSource,
    traceChar,
    setTraceChar,
    traceFontFamily,
    setTraceFontFamily,
    traceOpacity,
    setTraceOpacity,
    traceScale,
    setTraceScale,
    traceOffsetX,
    setTraceOffsetX,
    traceOffsetY,
    setTraceOffsetY,
    traceThreshold,
    setTraceThreshold,
    traceImageSrc,
    setTraceImageSrc,
    traceImageVersion,
    traceImageRef,
    fileInputRef,
    handleImageUpload,
    clearTraceImage,
    handleAutoBinarizeTrace,
  };
}

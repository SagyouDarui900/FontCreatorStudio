import React from 'react';
import {
  Lock,
  Unlock,
  ExternalLink,
  Save,
} from 'lucide-react';
import {
  ADJUST_OFFSET_MAX,
  ADJUST_OFFSET_MIN,
  ADJUST_SCALE_MAX,
  ADJUST_SCALE_MIN,
  TestPreviewState,
  clampAdjustOffset,
  clampAdjustScale,
} from '../hooks/useTestPreviewState';
import { DraftNumberInput } from './DraftNumberInput';

interface CharAdjustPositionAndScaleProps {
  state: TestPreviewState;
  hasEditCallback: boolean;
}

export const CharAdjustPositionAndScale: React.FC<CharAdjustPositionAndScaleProps> = ({
  state,
  hasEditCallback,
}) => {
  const {
    adjustDx,
    setAdjustDx,
    adjustDy,
    setAdjustDy,
    adjustScaleX,
    setAdjustScaleX,
    adjustScaleY,
    setAdjustScaleY,
    isAspectLocked,
    setIsAspectLocked,
    handleAutoCenterGlyph,
    handleJumpToMainEditor,
    themeClasses,
  } = state;

  const sectionCardCls =
    'p-3 rounded-xl border bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]';
  const stepperBtnCls =
    'h-6 w-6 inline-flex items-center justify-center rounded border border-[var(--fcs-border-strong)] bg-[var(--fcs-surface-card)] text-[var(--fcs-text)] text-xs font-bold hover:bg-[var(--fcs-surface-hover)] transition-colors shrink-0 select-none cursor-pointer';
  const numInputCls =
    'w-14 px-1 py-0.5 rounded border text-right font-mono tabular-nums font-bold text-xs shrink-0 bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-[var(--fcs-text)]';
  const chipBtnCls =
    'shrink-0 h-6 px-2 inline-flex items-center justify-center rounded border border-[var(--fcs-border-strong)] bg-[var(--fcs-surface-card)] text-[var(--fcs-text)] hover:bg-[var(--fcs-surface-hover)] transition-colors cursor-pointer text-[10.5px] whitespace-nowrap font-mono';

  return (
    <>
      {/* 1. Coordinate Position Offset (座標位置 X / Y) */}
      <div className={sectionCardCls}>
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold text-xs flex items-center space-x-1 text-[var(--fcs-text)]">
            <span>位置オフセット (X/Y)</span>
          </span>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={handleAutoCenterGlyph}
              className={`h-6 px-2 inline-flex items-center justify-center rounded border text-xs font-bold hover:opacity-90 transition-colors cursor-pointer ${themeClasses.accentBadge}`}
              title="文字をEM枠中央に自動整列"
            >
              中央整列
            </button>
            <button
              type="button"
              onClick={() => { setAdjustDx(0); setAdjustDy(0); }}
              className="h-6 px-2 inline-flex items-center justify-center rounded border border-[var(--fcs-border-strong)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] text-xs font-mono transition-colors cursor-pointer"
              title="位置を0リセット"
            >
              0
            </button>
          </div>
        </div>

        {/* Direct Number Input Fields & Sliders */}
        <div className="flex flex-col space-y-2.5">
          <div className="space-y-2.5 text-xs">
            {/* Direct Input & Slider X */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 font-mono font-bold text-xs shrink-0">X:</span>
              <button
                type="button"
                aria-label="X位置を-5U移動"
                onClick={() => setAdjustDx((prev) => Math.max(ADJUST_OFFSET_MIN, prev - 5))}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className={stepperBtnCls}
                title="-5 U"
              >
                -
              </button>
              <input
                type="range"
                min={ADJUST_OFFSET_MIN}
                max={ADJUST_OFFSET_MAX}
                aria-label="X位置オフセット スライダー"
                value={adjustDx}
                onChange={(e) => setAdjustDx(Number(e.target.value))}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="flex-1 cursor-pointer h-3 touch-none relative z-10"
              />
              <button
                type="button"
                aria-label="X位置を+5U移動"
                onClick={() => setAdjustDx((prev) => Math.min(ADJUST_OFFSET_MAX, prev + 5))}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className={stepperBtnCls}
                title="+5 U"
              >
                +
              </button>
              <DraftNumberInput
                value={adjustDx}
                min={ADJUST_OFFSET_MIN}
                max={ADJUST_OFFSET_MAX}
                allowNegative={true}
                clamp={clampAdjustOffset}
                onCommit={(val) => setAdjustDx(val)}
                ariaLabel="X位置オフセット (U)"
                className={numInputCls}
              />
              <span className="text-[10px] text-[var(--fcs-text-muted)] font-mono shrink-0" title="フォント単位 (UPM単位)">U</span>
            </div>

            {/* Direct Input & Slider Y */}
            <div className="flex items-center gap-1.5">
              <span className="w-5 font-mono font-bold text-xs shrink-0">Y:</span>
              <button
                type="button"
                aria-label="Y位置を-5U移動"
                onClick={() => setAdjustDy((prev) => Math.max(ADJUST_OFFSET_MIN, prev - 5))}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className={stepperBtnCls}
                title="-5 U"
              >
                -
              </button>
              <input
                type="range"
                min={ADJUST_OFFSET_MIN}
                max={ADJUST_OFFSET_MAX}
                aria-label="Y位置オフセット スライダー"
                value={adjustDy}
                onChange={(e) => setAdjustDy(Number(e.target.value))}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="flex-1 cursor-pointer h-3 touch-none relative z-10"
              />
              <button
                type="button"
                aria-label="Y位置を+5U移動"
                onClick={() => setAdjustDy((prev) => Math.min(ADJUST_OFFSET_MAX, prev + 5))}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className={stepperBtnCls}
                title="+5 U"
              >
                +
              </button>
              <DraftNumberInput
                value={adjustDy}
                min={ADJUST_OFFSET_MIN}
                max={ADJUST_OFFSET_MAX}
                allowNegative={true}
                clamp={clampAdjustOffset}
                onCommit={(val) => setAdjustDy(val)}
                ariaLabel="Y位置オフセット (U)"
                className={numInputCls}
              />
              <span className="text-[10px] text-[var(--fcs-text-muted)] font-mono shrink-0" title="フォント単位 (UPM単位)">U</span>
            </div>

            {/* Micro adjustment button rows for X and Y */}
            <div className="space-y-1.5 pt-1.5 border-t border-[var(--fcs-border)] text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-[var(--fcs-text-muted)] font-semibold shrink-0 text-[11px]">X微調整:</span>
                <div className="flex items-center space-x-1 font-mono overflow-x-auto no-scrollbar py-0.5">
                  {[-20, -10, -1, 1, 10, 20].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAdjustDx((prev) => clampAdjustOffset(prev + val))}
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      className={chipBtnCls}
                      title={`X座標 ${val > 0 ? '+' : ''}${val}`}
                    >
                      {val > 0 ? `+${val}` : val}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--fcs-text-muted)] font-semibold shrink-0 text-[11px]">Y微調整:</span>
                <div className="flex items-center space-x-1 font-mono overflow-x-auto no-scrollbar py-0.5">
                  {[-20, -10, -1, 1, 10, 20].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAdjustDy((prev) => clampAdjustOffset(prev + val))}
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      className={chipBtnCls}
                      title={`Y座標 ${val > 0 ? '+' : ''}${val}`}
                    >
                      {val > 0 ? `+${val}` : val}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Scale & Aspect Ratio (拡縮・縦横比) */}
      <div className={sectionCardCls}>
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold text-xs flex items-center space-x-1 text-[var(--fcs-text)]">
            <span>拡大縮小 & 縦横比</span>
          </span>
          <button
            type="button"
            aria-pressed={isAspectLocked}
            onClick={() => setIsAspectLocked(!isAspectLocked)}
            className={`h-6 px-2 rounded border inline-flex items-center space-x-1 text-[10.5px] transition-colors cursor-pointer ${
              isAspectLocked
                ? `${themeClasses.activeTool} border-transparent font-bold`
                : 'border-[var(--fcs-border-strong)] text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text)]'
            }`}
            title="縦横比固定切替"
          >
            {isAspectLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{isAspectLocked ? '縦横固定' : '自由変形'}</span>
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          {/* Width % Slider + Number Input + Stepper */}
          <div className="flex items-center gap-1.5">
            <span className="w-5 font-mono font-bold text-xs shrink-0">幅:</span>
            <button
              type="button"
              aria-label="幅倍率を-5%"
              onClick={() => {
                const val = Math.max(ADJUST_SCALE_MIN, adjustScaleX - 5);
                setAdjustScaleX(val);
                if (isAspectLocked) setAdjustScaleY(val);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className={stepperBtnCls}
              title="-5%"
            >
              -
            </button>
            <input
              type="range"
              min={ADJUST_SCALE_MIN}
              max={ADJUST_SCALE_MAX}
              aria-label="幅倍率 スライダー"
              value={adjustScaleX}
              onChange={(e) => {
                const val = Number(e.target.value);
                setAdjustScaleX(val);
                if (isAspectLocked) setAdjustScaleY(val);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="flex-1 cursor-pointer h-3 touch-none relative z-10"
            />
            <button
              type="button"
              aria-label="幅倍率を+5%"
              onClick={() => {
                const val = Math.min(ADJUST_SCALE_MAX, adjustScaleX + 5);
                setAdjustScaleX(val);
                if (isAspectLocked) setAdjustScaleY(val);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className={stepperBtnCls}
              title="+5%"
            >
              +
            </button>
            <DraftNumberInput
              value={adjustScaleX}
              min={ADJUST_SCALE_MIN}
              max={ADJUST_SCALE_MAX}
              allowNegative={false}
              clamp={clampAdjustScale}
              onCommit={(val) => {
                setAdjustScaleX(val);
                if (isAspectLocked) setAdjustScaleY(val);
              }}
              ariaLabel="幅倍率 (%)"
              className={numInputCls}
            />
            <span className="text-[10px] text-[var(--fcs-text-muted)] font-mono shrink-0">%</span>
          </div>

          {/* Height % Slider + Number Input + Stepper */}
          <div className="flex items-center gap-1.5">
            <span className="w-5 font-mono font-bold text-xs shrink-0">高:</span>
            <button
              type="button"
              aria-label="高さ倍率を-5%"
              onClick={() => {
                const val = Math.max(ADJUST_SCALE_MIN, adjustScaleY - 5);
                setAdjustScaleY(val);
                if (isAspectLocked) setAdjustScaleX(val);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className={stepperBtnCls}
              title="-5%"
            >
              -
            </button>
            <input
              type="range"
              min={ADJUST_SCALE_MIN}
              max={ADJUST_SCALE_MAX}
              aria-label="高さ倍率 スライダー"
              value={adjustScaleY}
              onChange={(e) => {
                const val = Number(e.target.value);
                setAdjustScaleY(val);
                if (isAspectLocked) setAdjustScaleX(val);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="flex-1 cursor-pointer h-3 touch-none relative z-10"
            />
            <button
              type="button"
              aria-label="高さ倍率を+5%"
              onClick={() => {
                const val = Math.min(ADJUST_SCALE_MAX, adjustScaleY + 5);
                setAdjustScaleY(val);
                if (isAspectLocked) setAdjustScaleX(val);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className={stepperBtnCls}
              title="+5%"
            >
              +
            </button>
            <DraftNumberInput
              value={adjustScaleY}
              min={ADJUST_SCALE_MIN}
              max={ADJUST_SCALE_MAX}
              allowNegative={false}
              clamp={clampAdjustScale}
              onCommit={(val) => {
                setAdjustScaleY(val);
                if (isAspectLocked) setAdjustScaleX(val);
              }}
              ariaLabel="高さ倍率 (%)"
              className={numInputCls}
            />
            <span className="text-[10px] text-[var(--fcs-text-muted)] font-mono shrink-0">%</span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-[var(--fcs-border)]">
            <div className="flex items-center space-x-1 font-mono overflow-x-auto no-scrollbar py-0.5">
              {[85, 90, 95, 100, 105, 110, 115].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => { setAdjustScaleX(s); setAdjustScaleY(s); }}
                  className={`shrink-0 h-6 px-2 inline-flex items-center justify-center rounded text-[10.5px] font-mono border whitespace-nowrap cursor-pointer ${
                    adjustScaleX === s && adjustScaleY === s
                      ? `${themeClasses.activeTool} border-transparent font-bold`
                      : 'border-[var(--fcs-border-strong)] bg-[var(--fcs-surface-card)] text-[var(--fcs-text)] hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                >
                  {s}%
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => { setAdjustScaleX(100); setAdjustScaleY(100); }}
              className={`text-[11px] hover:underline shrink-0 ml-2 font-semibold cursor-pointer ${themeClasses.accentText}`}
            >
              等倍
            </button>
          </div>
        </div>
      </div>

      {/* Main Canvas Jump Button */}
      {hasEditCallback && (
        <button
          type="button"
          onClick={handleJumpToMainEditor}
          className={`w-full py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.accentBorder} ${themeClasses.accentText} hover:bg-[var(--fcs-surface-hover)]`}
          title="この文字をメインキャンバスで開いて本格パス編集を行います"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>メイン編集でパス直接調整</span>
        </button>
      )}
    </>
  );
};

interface CharAdjustFooterProps {
  state: TestPreviewState;
  charLabel: string;
}

export const CharAdjustFooter: React.FC<CharAdjustFooterProps> = ({ state, charLabel }) => {
  const {
    activeGlyph,
    isPixelOnlyActiveGlyph,
    adjustDx,
    setAdjustDx,
    adjustDy,
    setAdjustDy,
    adjustScaleX,
    setAdjustScaleX,
    adjustScaleY,
    setAdjustScaleY,
    setMobileTab,
    handleApplyTransformToGlyph,
    themeClasses,
  } = state;

  const isDisabled =
    Boolean(activeGlyph?.locked) ||
    isPixelOnlyActiveGlyph ||
    (adjustDx === 0 && adjustDy === 0 && adjustScaleX === 100 && adjustScaleY === 100);

  return (
    <div className="pt-2.5 mt-2 border-t border-inherit space-y-2 shrink-0">
      <button
        type="button"
        onClick={handleApplyTransformToGlyph}
        disabled={isDisabled}
        className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors ${
          isDisabled
            ? 'bg-[var(--fcs-surface-inset)] text-[var(--fcs-text-muted)] opacity-60 cursor-not-allowed'
            : `${themeClasses.accentBtn} active:scale-98 shadow-sm cursor-pointer`
        }`}
      >
        <Save className="w-4 h-4" />
        <span>
          {activeGlyph?.locked
            ? `「${charLabel}」はロック中`
            : `「${charLabel}」の輪郭に永続保存`}
        </span>
      </button>

      <div className="flex items-center space-x-2">
        <button
          type="button"
          onClick={() => {
            setAdjustDx(0);
            setAdjustDy(0);
            setAdjustScaleX(100);
            setAdjustScaleY(100);
          }}
          className="flex-1 py-2 px-2 rounded-lg text-xs font-medium border border-[var(--fcs-border-strong)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] transition-colors text-center cursor-pointer"
        >
          微調整をリセット
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`md:hidden flex-1 py-2 px-2 rounded-lg text-xs font-bold border hover:opacity-90 transition-colors text-center cursor-pointer ${themeClasses.accentBadge}`}
        >
          プレビュー確認
        </button>
      </div>
    </div>
  );
};

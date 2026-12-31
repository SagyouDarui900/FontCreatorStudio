import React from 'react';
import {
  SlidersHorizontal,
  Grid,
  Shapes,
  Layers,
  FileCode,
  Wand2,
  Scaling,
  Blend,
  ArrowLeftRight,
  Ruler,
  Magnet,
  Braces,
  AlignJustify,
  Languages,
  ShieldCheck,
  Eye,
  PenTool,
  BarChart3,
  ArrowRight,
  ScanLine,
  Contrast,
  Merge,
} from 'lucide-react';
import { ThemeClasses, ThemeMode } from '../../../utils/theme';
import type { useModalContext } from '../../../contexts/ModalContext';
import { ToolMenuCard } from '../../modals/ToolMenuCard';

interface ToolsMenuMainSectionsProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isSimpleUi: boolean;
  isDetailedUi: boolean;
  onClose: () => void;
  openModal: ReturnType<typeof useModalContext>['openModal'];
  showMetricsDrawer?: boolean;
  onToggleMetricsDrawer?: () => void;
  showRadicals?: boolean;
  onToggleRadicals?: () => void;
  onOpenPixelStudio?: () => void;
  onOpenRadicalStudio: () => void;
  onOpenPenPresetsModal?: () => void;
  onOpenTraceModal: () => void;
  onOpenSvgModal: () => void;
  onOpenGlyphSynthesisModal?: () => void;
  onOpenBatchNormalizeModal: () => void;
  onOpenWeightInterpolationModal?: () => void;
  onOpenKerningModal?: () => void;
  onOpenQualityModal?: () => void;
  onOpenGlyphCompareModal?: () => void;
  onOpenOpenTypeFeaturesModal?: () => void;
  onOpenMojikumiStudio?: () => void;
  onOpenGridFittingModal?: () => void;
  section1TwoColCount: number;
  section2CardCount: number;
}

export const ToolsMenuMainSections: React.FC<ToolsMenuMainSectionsProps> = ({
  theme,
  themeClasses,
  isSimpleUi,
  isDetailedUi,
  onClose,
  openModal,
  showMetricsDrawer,
  onToggleMetricsDrawer,
  showRadicals,
  onToggleRadicals,
  onOpenPixelStudio,
  onOpenRadicalStudio,
  onOpenPenPresetsModal,
  onOpenTraceModal,
  onOpenSvgModal,
  onOpenGlyphSynthesisModal,
  onOpenBatchNormalizeModal,
  onOpenWeightInterpolationModal,
  onOpenKerningModal,
  onOpenQualityModal,
  onOpenGlyphCompareModal,
  onOpenOpenTypeFeaturesModal,
  onOpenMojikumiStudio,
  onOpenGridFittingModal,
  section1TwoColCount,
  section2CardCount,
}) => (
  <>
    {/* Mobile & Tablet Drawer Triggers (< lg) */}
    {(onToggleMetricsDrawer || onToggleRadicals) && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:hidden">
        {onToggleMetricsDrawer && (
          <button
            onClick={() => {
              onToggleMetricsDrawer();
              onClose();
            }}
            className={`w-full p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
              showMetricsDrawer
                ? themeClasses.activeTool
                : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
            }`}
          >
            <div className="flex items-center space-x-2 min-w-0 flex-1 mr-2">
              <SlidersHorizontal
                className={`w-4 h-4 shrink-0 ${
                  showMetricsDrawer ? 'text-current' : themeClasses.accentText
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate" title="メトリクスパネル">メトリクスパネル</div>
                <div
                  className={`text-[11px] jp-wrap leading-tight ${
                    showMetricsDrawer ? 'text-current opacity-90' : themeClasses.textMuted
                  }`}
                >
                  {showMetricsDrawer ? '表示中 (タップで閉じる)' : '文字枠・送り幅の調整'}
                </div>
              </div>
            </div>
            <span
              className={`text-xs font-bold shrink-0 inline-flex items-center gap-1 ${
                showMetricsDrawer ? 'text-current' : themeClasses.accentText
              }`}
            >
              {showMetricsDrawer ? (
                '閉じる'
              ) : (
                <>
                  <span>開く</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </>
              )}
            </span>
          </button>
        )}
        {onToggleRadicals && (
          <button
            onClick={() => {
              onToggleRadicals();
              onClose();
            }}
            className={`w-full p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
              showRadicals
                ? themeClasses.activeTool
                : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
            }`}
          >
            <div className="flex items-center space-x-2 min-w-0 flex-1 mr-2">
              <Layers
                className={`w-4 h-4 shrink-0 ${
                  showRadicals ? 'text-current' : themeClasses.accentText
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate" title="部首パレット">部首パレット</div>
                <div
                  className={`text-[11px] jp-wrap leading-tight ${
                    showRadicals ? 'text-current opacity-90' : themeClasses.textMuted
                  }`}
                >
                  {showRadicals ? '表示中 (タップで閉じる)' : '康熙214部首・パーツ挿入'}
                </div>
              </div>
            </div>
            <span
              className={`text-xs font-bold shrink-0 inline-flex items-center gap-1 ${
                showRadicals ? 'text-current' : themeClasses.accentText
              }`}
            >
              {showRadicals ? (
                '閉じる'
              ) : (
                <>
                  <span>開く</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </>
              )}
            </span>
          </button>
        )}
      </div>
    )}

    {/* Section 1: 作字・編集ツール */}
    <div>
      <div className={`px-0.5 pb-1.5 text-[11px] font-bold tracking-wider ${themeClasses.textMuted}`}>
        作字・編集ツール
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {/* Pixel Font */}
        {!isSimpleUi && onOpenPixelStudio && (
          <ToolMenuCard
            icon={<Grid className="w-4 h-4" />}
            title="ピクセルフォント"
            description="ドット絵形式の作字・グリッド編集"
            onClick={() => {
              onOpenPixelStudio();
              onClose();
            }}
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {/* Radical / Parts Studio */}
        <ToolMenuCard
          icon={<Shapes className="w-4 h-4" />}
          title="部首スタジオ"
          description="カスタム部首・パーツの作成・編集"
          onClick={() => {
            onOpenRadicalStudio();
            onClose();
          }}
          theme={theme}
          themeClasses={themeClasses}
        />

        {/* Custom Pen Creation */}
        {onOpenPenPresetsModal && (
          <ToolMenuCard
            icon={<PenTool className="w-4 h-4" />}
            title="カスタムペン"
            description="筆先形状・入り抜き・筆圧設定"
            onClick={() => {
              onOpenPenPresetsModal();
              onClose();
            }}
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {/* Image / Photo Trace */}
        <ToolMenuCard
          icon={<Layers className="w-4 h-4" />}
          title="下絵トレース"
          description="手書きノートや画像からの輪郭抽出"
          onClick={() => {
            onOpenTraceModal();
            onClose();
          }}
          span={section1TwoColCount % 2 === 1 ? 2 : 1}
          theme={theme}
          themeClasses={themeClasses}
        />

        {/* SVG Vectorizer Import */}
        <ToolMenuCard
          icon={<FileCode className="w-4 h-4" />}
          title="SVGインポート & 画像ベクター化"
          description="SVGパス取り込み・画像のベクター変換"
          onClick={() => {
            onOpenSvgModal();
            onClose();
          }}
          span={2}
          theme={theme}
          themeClasses={themeClasses}
        />

        {/* Handwriting Sheet Export & Batch Scan Import */}
        <ToolMenuCard
          icon={<ScanLine className="w-4 h-4" />}
          title="手書きシート出力 & 一括取込"
          description="A4原稿を印刷しスキャンから一括切り出し"
          onClick={() => {
            openModal('handwritingSheet');
            onClose();
          }}
          span={2}
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>

    {/* Section 2: 自動化・フォント調整 */}
    <div className={`pt-2 border-t ${themeClasses.border}`}>
      <div className={`px-0.5 pb-1.5 text-[11px] font-bold tracking-wider ${themeClasses.textMuted}`}>
        自動化・フォント調整
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {/* 1. 自動化・一括生成 (theme accent / emerald) */}
        {onOpenGlyphSynthesisModal && (
          <ToolMenuCard
            icon={<Wand2 className="w-4 h-4" />}
            title="濁点・小書き合成"
            description="清音から濁音・促音・拗音を一括生成"
            onClick={() => {
              onOpenGlyphSynthesisModal();
              onClose();
            }}
            accent="emerald"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        <ToolMenuCard
          icon={<Scaling className="w-4 h-4" />}
          title="サイズ・太さ統一"
          description="字面枠や線の太さの一括正規化"
          onClick={() => {
            onOpenBatchNormalizeModal();
            onClose();
          }}
          accent="emerald"
          theme={theme}
          themeClasses={themeClasses}
        />

        {!isSimpleUi && onOpenWeightInterpolationModal && (
          <ToolMenuCard
            icon={<Blend className="w-4 h-4" />}
            title="ウェイト補間 & ファミリー生成"
            description="太さの異なるファミリー書体を生成"
            onClick={() => {
              onOpenWeightInterpolationModal();
              onClose();
            }}
            accent="emerald"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {!isSimpleUi && (
          <ToolMenuCard
            icon={<Merge className="w-4 h-4" />}
            title="合成フォント作成"
            description="外部フォントから不足文字範囲を補完・統合"
            onClick={() => {
              openModal('fontMerge');
              onClose();
            }}
            accent="emerald"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {/* 2. 余白・座標・整列 (sky) */}
        {onOpenKerningModal && (
          <ToolMenuCard
            icon={<ArrowLeftRight className="w-4 h-4" />}
            title="カーニング & 余白調整"
            description="文字ペアの間隔・余白設定"
            onClick={() => {
              onOpenKerningModal();
              onClose();
            }}
            accent="sky"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        <ToolMenuCard
          icon={<Ruler className="w-4 h-4" />}
          title="ライブメトリクス調整"
          description="組版プレビューしながら余白を調整"
          onClick={() => {
            openModal('metricsWindow');
            onClose();
          }}
          accent="sky"
          theme={theme}
          themeClasses={themeClasses}
        />

        {!isSimpleUi && onOpenGridFittingModal && (
          <ToolMenuCard
            icon={<Magnet className="w-4 h-4" />}
            title="グリッド整列 & ヒンティング"
            description="低解像度向けの自動ヒンティング"
            onClick={() => {
              onOpenGridFittingModal();
              onClose();
            }}
            accent="sky"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {/* 3. 高度組版・文字仕様 (violet) */}
        {!isSimpleUi && onOpenOpenTypeFeaturesModal && (
          <ToolMenuCard
            icon={<Braces className="w-4 h-4" />}
            title={isDetailedUi ? '縦書き・合字 (OpenType) [詳細]' : '縦書き・合字 (OpenType)'}
            description="縦書き字形・合字のOpenType設定"
            onClick={() => {
              onOpenOpenTypeFeaturesModal();
              onClose();
            }}
            accent="violet"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {!isSimpleUi && onOpenMojikumiStudio && (
          <ToolMenuCard
            icon={<AlignJustify className="w-4 h-4" />}
            title={isDetailedUi ? '文字組み・組版スタジオ [詳細]' : '文字組み・組版スタジオ'}
            description="ベタ/ツメ/アケ比較・アキ量・禁則"
            onClick={() => {
              onOpenMojikumiStudio();
              onClose();
            }}
            accent="violet"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {!isSimpleUi && (
          <ToolMenuCard
            icon={<Languages className="w-4 h-4" />}
            title={isDetailedUi ? 'IVS 異体字管理 [拡張]' : 'IVS 異体字管理'}
            description="辻・葛・辺などの異体字セレクタ"
            onClick={() => {
              openModal('ivsManager');
              onClose();
            }}
            accent="violet"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {/* 4. 検証・比較・進捗 (amber) */}
        {onOpenQualityModal && (
          <ToolMenuCard
            icon={<ShieldCheck className="w-4 h-4" />}
            title="品質チェック・診断"
            description="重複ノード・極点・パス交差の検査"
            onClick={() => {
              onOpenQualityModal();
              onClose();
            }}
            accent="amber"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        {onOpenGlyphCompareModal && (
          <ToolMenuCard
            icon={<Eye className="w-4 h-4" />}
            title="グリフ比較"
            description="複数文字の重ね合わせバランス確認"
            onClick={() => {
              onOpenGlyphCompareModal();
              onClose();
            }}
            accent="amber"
            theme={theme}
            themeClasses={themeClasses}
          />
        )}

        <ToolMenuCard
          icon={<Contrast className="w-4 h-4" />}
          title="黒みバランス診断"
          description="文字種ごとの濃淡・太さの偏りを検出補正"
          onClick={() => {
            openModal('inkDensity');
            onClose();
          }}
          accent="amber"
          theme={theme}
          themeClasses={themeClasses}
        />

        <ToolMenuCard
          icon={<BarChart3 className="w-4 h-4" />}
          title="JIS規格・制作進捗"
          description="常用・JIS漢字の作字進捗を確認"
          onClick={() => {
            openModal('jisProgress');
            onClose();
          }}
          span={section2CardCount % 2 === 1 ? 2 : 1}
          accent="amber"
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  </>
);

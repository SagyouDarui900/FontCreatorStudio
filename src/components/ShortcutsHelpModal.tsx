import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Search, Maximize2, Minimize2 } from 'lucide-react';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { BeginnerTutorialTab } from './help/BeginnerTutorialTab';
import { GlossaryTab } from './help/GlossaryTab';
import { FeedbackTab } from './help/FeedbackTab';
import { useIsTopModal, useDialogFocusTrap } from './modals/ModalStackFrame';
import { ModalFooter } from './modals/ModalFooter';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { ShortcutActionId } from '../types';
import { formatShortcutComboTokens, resolveShortcutCombo } from '../utils/userPreferences';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  initialTab?: 'tutorial' | 'glossary' | 'features' | 'shortcuts' | 'faq' | 'feedback';
}

type ShortcutCategoryId = 'mouse' | 'tools' | 'drawing' | 'view' | 'nav' | 'edit' | 'modal';

interface ShortcutItem {
  keys: string[];
  description: string;
  category: ShortcutCategoryId;
  actionId?: ShortcutActionId;
  dynamicId?: 'nudge' | 'pan_hold' | 'shift_confirm' | 'redo_alt';
}

const BASE_SHORTCUTS: ShortcutItem[] = [
  // マウス・ホイール
  { keys: ['ホイール'], description: 'キャンバスを上下にスクロール', category: 'mouse' },
  { keys: ['Shift', '+', 'ホイール'], description: 'キャンバスを左右にスクロール', category: 'mouse' },
  { keys: ['Ctrl / ⌘', '+', 'ホイール'], description: 'カーソル位置を中心に拡大・縮小（10%〜3200%）', category: 'mouse' },
  { keys: ['Alt', '+', 'ホイール'], description: 'ブラシ・消しゴムのサイズを変更', category: 'mouse' },
  { keys: ['中ボタンドラッグ'], description: 'キャンバスをパン移動', category: 'mouse' },
  { keys: ['Space', '+', '左ドラッグ'], description: 'キャンバスをパン移動', category: 'mouse', dynamicId: 'pan_hold' },
  { keys: ['パスをダブルクリック'], description: '対象輪郭を選択してノード編集モードに切り替え', category: 'mouse' },
  { keys: ['Shift', '+', '左クリック'], description: '選択中の輪郭・ノードへの追加と除外を切り替え', category: 'mouse' },
  { keys: ['右クリック'], description: '反転・回転・2 次/3 次ベジェ変換・部首登録メニューを表示', category: 'mouse' },
  { keys: ['Shift', '+', 'ドラッグ'], description: '筆描画時に直前位置から水平・垂直・45 度の直線を描画', category: 'mouse' },

  // ツール切替
  { keys: ['B'], actionId: 'tool_brush', description: '筆ブラシツールに切り替え', category: 'tools' },
  { keys: ['P'], actionId: 'tool_pen', description: 'ペンツール（ベジェ曲線）に切り替え', category: 'tools' },
  { keys: ['V'], actionId: 'tool_select', description: '選択ツール（移動・変形）に切り替え', category: 'tools' },
  { keys: ['A'], actionId: 'tool_node', description: 'ノード編集ツールに切り替え', category: 'tools' },
  { keys: ['E'], actionId: 'tool_eraser', description: '消しゴムツールに切り替え', category: 'tools' },
  { keys: ['K'], actionId: 'tool_fill', description: '塗りつぶしツール（バケツ）に切り替え', category: 'tools' },
  { keys: ['R'], actionId: 'tool_rect', description: '長方形ツールに切り替え（下絵調整中は位置リセット）', category: 'tools' },
  { keys: ['O'], actionId: 'tool_ellipse', description: '楕円ツールに切り替え', category: 'tools' },
  { keys: ['M'], actionId: 'tool_ruler', description: '定規ツール（距離計測）に切り替え', category: 'tools' },

  // 描画・パス編集
  { keys: ['Ctrl / ⌘', '+', 'C'], actionId: 'copy_glyph', description: '現在の文字の輪郭をコピー', category: 'drawing' },
  { keys: ['Ctrl / ⌘', '+', 'V'], actionId: 'paste_glyph', description: 'コピーした輪郭を貼り付け', category: 'drawing' },
  { keys: ['↑', '↓', '←', '→'], description: '選択要素を移動（環境設定・カスタマイズで移動幅を変更可）', category: 'drawing', dynamicId: 'nudge' },
  { keys: ['C'], actionId: 'toggle_node_type', description: 'ペン描画中はパスを閉じて確定 / ノード選択中はスムーズとコーナーを切り替え', category: 'drawing' },
  { keys: ['Alt', '+', 'S'], actionId: 'simplify_path', description: 'パスの単純化を実行（ノード数を削減）', category: 'drawing' },
  { keys: ['Shift', '+', 'Alt', '+', 'S'], actionId: 'auto_space', description: '左右余白（サイドベアリング）と送り幅を自動設定', category: 'drawing' },
  { keys: ['Shift', '+', 'S'], actionId: 'smooth_stroke', description: '選択ストロークを平滑化', category: 'drawing' },
  { keys: ['['], actionId: 'brush_shrink', description: 'ブラシサイズを縮小（筆ブラシツール時）', category: 'drawing' },
  { keys: [']'], actionId: 'brush_grow', description: 'ブラシサイズを拡大（筆ブラシツール時）', category: 'drawing' },
  { keys: ['Shift', '+', '['], actionId: 'eraser_shrink', description: '消しゴムサイズを縮小（消しゴムツール時）', category: 'drawing' },
  { keys: ['Shift', '+', ']'], actionId: 'eraser_grow', description: '消しゴムサイズを拡大（消しゴムツール時）', category: 'drawing' },
  { keys: ['Enter'], actionId: 'confirm_action', description: 'ペン描画中は開いたパスとして確定 / 定規計測中は計測線をストローク化 / 通常時は次の文字へ移動', category: 'drawing' },
  { keys: ['Shift', '+', 'Enter'], dynamicId: 'shift_confirm', description: 'ペン描画中はパスを閉じて確定（3 点以上） / 通常時は前の文字に移動', category: 'nav' },
  { keys: ['Backspace', '/', 'Delete'], actionId: 'delete_selected', description: 'ペン描画中は直前の 1 点を削除 / 通常時は選択要素を削除', category: 'drawing' },

  // 表示・ズーム
  { keys: ['0'], actionId: 'zoom_fit', description: 'キャンバス全体を画面にフィット', category: 'view' },
  { keys: ['1'], actionId: 'zoom_100', description: '等倍表示（100%）', category: 'view' },
  { keys: ['W'], actionId: 'zoom_width', description: 'キャンバス幅に合わせて拡大', category: 'view' },
  { keys: ['+'], actionId: 'zoom_in', description: 'ズームイン', category: 'view' },
  { keys: ['-'], actionId: 'zoom_out', description: 'ズームアウト', category: 'view' },
  { keys: ['F'], actionId: 'toggle_full_canvas', description: '集中モード（サイドバー収納の全面表示切替）（このモーダルを開いているときは F でモーダルの全画面を切り替える）', category: 'view' },
  { keys: ['Shift', '+', 'O', 'または', 'Alt + O', 'または', 'Alt + W'], actionId: 'toggle_outline', description: '輪郭線表示と塗りつぶし表示を切り替え', category: 'view' },
  { keys: ['N'], actionId: 'toggle_nodes', description: 'ノードとハンドルの表示を切り替え', category: 'view' },
  { keys: ['G'], actionId: 'toggle_grid', description: '方眼グリッドの表示を切り替え', category: 'view' },
  { keys: ['H'], actionId: 'toggle_crosshair', description: '照準ポインター・十字線の表示を切り替え', category: 'view' },

  // 文字移動
  { keys: ['Alt', '+', '→'], actionId: 'next_glyph', description: '次の文字に移動（選択中は微調整ナッジ / 文字一覧フォーカス時はページ送り）', category: 'nav' },
  { keys: ['Alt', '+', '←'], actionId: 'prev_glyph', description: '前の文字に移動（選択中は微調整ナッジ / 文字一覧フォーカス時はページ送り）', category: 'nav' },
  { keys: ['?'], actionId: 'open_help', description: '操作ガイド・ショートカットを開く', category: 'nav' },

  // 履歴・保存
  { keys: ['Ctrl / ⌘', '+', 'Z'], actionId: 'undo', description: '元に戻す（ペン描画中は直前の 1 点を取り消し）', category: 'edit' },
  { keys: ['Ctrl / ⌘', '+', 'Shift', '+', 'Z'], actionId: 'redo', description: 'やり直す', category: 'edit' },
  { keys: ['Ctrl / ⌘', '+', 'Y'], dynamicId: 'redo_alt', description: 'やり直す（代替キー）', category: 'edit' },
  { keys: ['Ctrl / ⌘', '+', 'S'], actionId: 'save_glyph', description: '現在の作業をブラウザに保存（ファイルのダウンロードはしない）', category: 'edit' },
  { keys: ['Esc'], actionId: 'cancel_action', description: 'ペン描画の中止 / 選択解除 / モーダルを閉じる', category: 'edit' },

  // 各モーダル内ショートカット
  { keys: ['R'], description: '品質チェック・診断: 再スキャンを実行 / 保存・バックアップ管理: 一覧を再読込', category: 'modal' },
  { keys: ['D'], description: '品質チェック・診断: 品質問題一覧とプロジェクト診断を切り替え', category: 'modal' },
  { keys: ['H'], description: '品質チェック・診断: 過密グリフがあればヒートマップを開く', category: 'modal' },
  { keys: ['/'], description: '品質チェック・診断: 検索入力欄にフォーカス', category: 'modal' },
  { keys: ['1 ~ 7'], description: '品質チェック・診断: 検査カテゴリを切り替え', category: 'modal' },
  { keys: ['1 ~ 5'], description: '保存・バックアップ管理: タブを切り替え（F で全画面切替）', category: 'modal' },
  { keys: ['Enter'], description: '密度ヒートマップ: 過密な輪郭を一括単純化', category: 'modal' },
  { keys: ['1 / 2 / 3'], description: '密度ヒートマップ: 単純化強度（2 px / 3.5 px / 5 px）を切り替え', category: 'modal' },
  { keys: ['P / H / M'], description: '密度ヒートマップ: 密集度ドット / ホットスポット / 基準線の表示を切り替え', category: 'modal' },
  { keys: ['+ / - / 0 / ← / →'], description: '密度ヒートマップ: 拡大・縮小・等倍 / 前後の過密文字へ移動（Ctrl+Z で元に戻す・F で全画面）', category: 'modal' },
  { keys: ['← / → / Alt+矢印 / Ctrl+矢印'], description: 'メトリクス画面: 文字選択 / 送り幅・LSB 調整 / ペアカーニング調整（Shift で 10 単位）', category: 'modal' },
  { keys: ['F / Z'], description: 'テストプレビュー: 全画面切替 / サイドバー・上部操作欄の収納切替', category: 'modal' },
];

const SHORTCUT_CATEGORIES: { id: 'all' | ShortcutCategoryId; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'mouse', label: 'マウス・ホイール' },
  { id: 'tools', label: 'ツール' },
  { id: 'drawing', label: '描画・編集' },
  { id: 'view', label: '表示・ズーム' },
  { id: 'nav', label: '文字移動' },
  { id: 'edit', label: '履歴・保存' },
  { id: 'modal', label: '各画面内' },
];

const FEATURE_ITEMS = [
  {
    title: '筆ブラシツールと手ブレ補正',
    body: '毛筆・万年筆・丸ペンなどの筆スタイルを選択し、手書き座標を平滑化して閉じたベクター輪郭を生成します。',
  },
  {
    title: '濁点・小書き合成',
    body: '「か・さ・た・は」などの清音グリフを基に、濁点（゛）・半濁点（゜）付き文字や「っ・ゃ・ゅ・ょ」を一括生成します。',
  },
  {
    title: '部首スタジオ（パーツ管理）',
    body: '「さんずい」「きへん」などのパーツを部首として保存し、別の漢字キャンバスへ配置・統合して再利用できます。',
  },
  {
    title: '下絵トレースと SVG インポート',
    body: 'PNG / JPG / SVG 画像やベクターパスを読み込み、フォント座標系（1000 UPM）の輪郭に変換・トレースできます。',
  },
  {
    title: 'クラスカーニングと OpenType 拡張 (calt)',
    body: '似た形状の文字グループ単位でのカーニング調整や、手書きの連続文字揺らぎ置換（calt）、スタイルセット、縦書きメトリクス個別調整に対応しています。',
  },
  {
    title: '品質チェック・診断と輪郭修復',
    body: '極値ノード不足、パスの向き不整合、自己交差、重複頂点、過剰ノードを検出し、文字単位または一括で修復できます。',
  },
  {
    title: '見本帳 (Type Specimen) と多形式出力',
    body: 'OTF / TTF / WOFF2 / Web フォントキット形式に加え、見本帳の PDF 印刷・HTML 出力や、5 段階ウェイト補間・バリアブルフォント基盤の書き出しに対応しています。',
  },
  {
    title: 'IndexedDB 差分保存とローカルファイル同期',
    body: 'グリフ単位の IndexedDB 差分ストア保存と、File System Access API による単一プロジェクトファイル（.fontproj.json）の上書き自動同期により、大容量プロジェクトでも安全に保存できます。',
  },
  {
    title: 'Web Worker によるバックグラウンド処理',
    body: 'フォントコンパイル、WOFF2 圧縮、ウェイト一括 ZIP 生成などの処理を Worker スレッドで実行し、UI 操作への影響を軽減します。',
  },
  {
    title: 'タッチ操作と集中モード',
    body: 'スタイラスペンのパームリジェクション、2 本指 / 3 本指ジェスチャー、F キーによる全画面集中モードに対応しています。',
  },
];

const FAQ_ITEMS = [
  {
    question: '作成したフォントは商用利用や再配布ができますか。',
    answer:
      '自分で描画・作成したグリフの権利は制作者に帰属するため、商業印刷、Web サイト、ゲーム、動画字幕など用途を問わず利用・配布できます。既存の外部フォントを読み込んで改変する場合は、元フォントのライセンス条件に従ってください。',
  },
  {
    question: '出力した .otf ファイルを Windows / macOS にインストールする手順を教えてください。',
    answer:
      'Windows ではダウンロードした .otf ファイルを右クリックして「インストール」（または「すべてのユーザーに対してインストール」）を実行します。macOS ではファイルをダブルクリックして Font Book を開き、「フォントをインストール」を選択します。',
  },
  {
    question: 'iPad や iPhone で作成したフォントを使うにはどうすればよいですか。',
    answer:
      '書き出し時に共有メニューから「ファイル」アプリへ保存したのち、Fontcase や iFont などのフォント管理アプリに .otf を取り込んで構成プロファイルをインストールすると、Pages や CLIP STUDIO PAINT 等で利用できます。',
  },
  {
    question: '作業途中のデータを端末外にバックアップできますか。',
    answer:
      '機能メニューの「セーブ保存 (.fontproj.json)」またはローカルファイル同期からプロジェクトファイル（.fontproj.json）を保存できます。別端末や別ブラウザで作業を再開する場合は、ファイル読込から読み込んでください。',
  },
  {
    question: 'Apple Pencil で筆圧に応じて線の太さを変える設定はどこにありますか。',
    answer:
      '筆ブラシツール選択時のサブツールバーにある筆圧設定から、筆圧（高 / 標準 / 低 / OFF）を変更できます。手の接触を防ぐパームリジェクションは環境設定・カスタマイズから切り替えられます。',
  },
  {
    question: '画数の多い漢字でノード数が増えすぎた場合はどうすればよいですか。',
    answer:
      'Alt + S（パスの単純化）を実行すると、輪郭形状の誤差を抑えたまま不要なノードを削減できます。品質チェック・診断内の「密度ヒートマップ」から文字全体を一括で単純化することも可能です。',
  },
  {
    question: '不具合を見つけた場合はどこに報告すればよいですか。',
    answer:
      '「不具合報告」タブのリンクから GitHub Issue を作成してください。再現手順、使用端末・ブラウザ、プロジェクト JSON ファイルを添えると原因調査が行いやすくなります。',
  },
];

type MainTab = 'tutorial' | 'glossary' | 'features' | 'shortcuts' | 'faq' | 'feedback';

const TABS: { id: MainTab; label: string; mobileLabel?: string }[] = [
  { id: 'tutorial', label: '操作手順' },
  { id: 'glossary', label: '用語辞典' },
  { id: 'features', label: '機能一覧' },
  { id: 'shortcuts', label: 'ショートカット' },
  { id: 'faq', label: 'よくある質問' },
  { id: 'feedback', label: '不具合報告' },
];

export const ShortcutsHelpModal: React.FC<ShortcutsHelpModalProps> = ({
  isOpen,
  onClose,
  theme,
  initialTab = 'tutorial',
}) => {
  const [activeTab, setActiveTab] = useState<MainTab>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<'all' | ShortcutCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const { preferences } = useUserPreferences();

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const isTopModal = useIsTopModal();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useDialogFocusTrap(modalRef, isOpen && isTopModal, () => {
    if (isFullscreen) {
      setIsFullscreen(false);
    } else {
      onClose();
    }
  });

  // Keyboard shortcut: F toggles fullscreen outside form fields
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal]);

  const resolvedShortcuts = useMemo<ShortcutItem[]>(() => {
    const confirmCombo = resolveShortcutCombo(preferences, 'confirm_action');
    const redoCombo = resolveShortcutCombo(preferences, 'redo');

    return BASE_SHORTCUTS.filter((item) => {
      if (item.dynamicId === 'shift_confirm') return confirmCombo === 'enter';
      if (item.dynamicId === 'redo_alt') return redoCombo === 'ctrl+shift+z';
      return true;
    }).map((item) => {
      if (!item.actionId) {
        switch (item.dynamicId) {
          case 'nudge':
            return {
              ...item,
              description: `選択要素を ${preferences.nudgeStep}単位移動（Shift で ${preferences.nudgeShiftStep}単位、Alt で ${preferences.nudgeAltStep}単位）`,
            };
          case 'pan_hold': {
            const panCombo = resolveShortcutCombo(preferences, 'pan_hold');
            if (panCombo && panCombo !== 'space') {
              return {
                ...item,
                keys: [...formatShortcutComboTokens(panCombo), '+', '左ドラッグ'],
              };
            }
            return item;
          }
          default:
            return item;
        }
      }

      const combo = resolveShortcutCombo(preferences, item.actionId);
      if (!combo) return item;

      if (item.actionId === 'toggle_outline' && combo === 'shift+o') {
        return item; // Preserve 'Shift + O または Alt + O または Alt + W'
      }
      if (item.actionId === 'delete_selected' && combo === 'delete') {
        return item; // Preserve 'Backspace / Delete'
      }

      return {
        ...item,
        keys: formatShortcutComboTokens(combo),
      };
    });
  }, [preferences]);

  const filteredShortcuts = useMemo(() => {
    return resolvedShortcuts.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesDesc = item.description.toLowerCase().includes(q);
        const matchesKey = item.keys.some((k) => k.toLowerCase().includes(q));
        return matchesDesc || matchesKey;
      }
      return true;
    });
  }, [resolvedShortcuts, selectedCategory, searchQuery]);

  if (!isOpen) return null;

  const dividerClass = themeClasses.border;
  const headingText = themeClasses.textPrimary;
  const mutedText = themeClasses.textMuted;
  const subtleText = themeClasses.textMuted;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[60] anim-fade ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex items-center justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="操作ガイド・ショートカット"
        tabIndex={-1}
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none shadow-none'
            : `w-full h-[100dvh] sm:h-auto max-w-5xl xl:max-w-6xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-2.5 sm:pt-2.5 border-b shrink-0 ${themeClasses.headerBg} ${dividerClass}`}
        >
          <div className="min-w-0 flex-1 pr-3 flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
            <h2 className={`text-sm sm:text-base font-bold truncate ${headingText}`}>
              操作ガイド・ショートカット
            </h2>
            <p className={`text-xs truncate ${themeClasses.textMuted}`}>
              作字手順、用語解説、機能概要、キーボード操作
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex px-2.5 py-1.5 rounded-lg border text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常サイズに戻す (F)' : '全画面で表示する (F)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">通常表示</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">全画面</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className={`p-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav
          role="tablist"
          aria-label="ガイド項目"
          className={`flex items-center px-3.5 sm:px-5 border-b shrink-0 gap-4 sm:gap-6 overflow-x-auto custom-scrollbar min-w-0 text-xs ${themeClasses.subtoolbarBg} ${dividerClass}`}
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 min-h-[44px] sm:min-h-0 border-b-2 shrink-0 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? `${themeClasses.accentBorder} ${themeClasses.accentText} font-bold`
                    : `border-transparent ${themeClasses.textMuted} hover:opacity-100 font-medium`
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {activeTab === 'tutorial' && (
            <BeginnerTutorialTab
              isLight={isLight}
              themeClasses={themeClasses}
              onOpenGlossary={() => setActiveTab('glossary')}
              onOpenFaq={() => setActiveTab('faq')}
            />
          )}

          {activeTab === 'glossary' && <GlossaryTab isLight={isLight} themeClasses={themeClasses} />}

          {activeTab === 'features' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h3 className={`text-xs font-bold ${headingText}`}>主な機能</h3>
                <p className={`text-xs ${mutedText}`}>
                  文字の描画から品質検査・書き出しまでに利用する機能の一覧です。
                </p>
              </div>

              <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3 pt-3 border-t ${dividerClass}`}>
                {FEATURE_ITEMS.map((item) => (
                  <div
                    key={item.title}
                    className={`pb-3 border-b ${dividerClass} space-y-1`}
                  >
                    <h4 className={`text-xs font-bold ${headingText}`}>{item.title}</h4>
                    <p className={`text-xs leading-relaxed ${mutedText}`}>{item.body}</p>
                  </div>
                ))}
              </div>

              <div className="pt-1 space-y-1">
                <h4 className={`text-xs font-bold ${headingText}`}>
                  字面枠と余白（サイドベアリング）の目安
                </h4>
                <p className={`text-xs leading-relaxed ${mutedText}`}>
                  文字が隣り合って重ならないように、キャンバス内の字面枠を目安に輪郭を配置します。文字描画後に Shift + Alt + S を押すと、輪郭の幅に応じて左右余白と送り幅を自動設定できます。
                </p>
              </div>
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="space-y-3">
              {/* Search & Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${subtleText}`} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="操作名やキーで検索（例: 単純化, ズーム, Ctrl, Shift）"
                    className={`w-full pl-9 pr-8 py-2 sm:py-1.5 rounded-md border text-xs outline-none transition-colors focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                  {searchQuery !== '' && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="検索をクリア"
                      className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer ${subtleText} hover:opacity-80`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <span className={`text-xs font-mono tabular-nums shrink-0 ${subtleText}`}>
                  {filteredShortcuts.length} 件
                </span>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs custom-scrollbar">
                {SHORTCUT_CATEGORIES.map((cat) => {
                  const isActive = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-2.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-md font-medium shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
                        isActive
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Shortcut Table */}
              {filteredShortcuts.length > 0 ? (
                <div className={`border-t ${dividerClass} grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8`}>
                  {filteredShortcuts.map((item, idx) => (
                    <div
                      key={`${item.category}-${idx}`}
                      className={`py-2.5 border-b ${dividerClass} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 text-xs min-w-0`}
                    >
                      <span className={`min-w-0 flex-1 jp-wrap leading-snug ${headingText}`}>
                        {item.description}
                      </span>
                      <div className="flex items-center flex-wrap gap-1 min-w-0 sm:max-w-[52%] sm:justify-end">
                        {item.keys.map((k, kIdx) =>
                          k === 'または' || k === '+' || k === '/' ? (
                            <span key={kIdx} className={`px-0.5 text-[11px] ${subtleText}`}>
                              {k}
                            </span>
                          ) : (
                            <kbd
                              key={kIdx}
                              className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[11px] border ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                            >
                              {k}
                            </kbd>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={`text-center py-8 text-xs ${subtleText}`}>
                  一致するショートカットはありません。
                </p>
              )}
            </div>
          )}

          {activeTab === 'faq' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h3 className={`text-xs font-bold ${headingText}`}>よくある質問</h3>
                <p className={`text-xs ${mutedText}`}>
                  フォントの利用範囲、OS への導入手順、バックアップに関する質問と回答です。
                </p>
              </div>
              <dl className={`grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8 border-t ${dividerClass}`}>
                {FAQ_ITEMS.map((item) => (
                  <div key={item.question} className={`py-3 border-b ${dividerClass} space-y-1`}>
                    <dt className={`text-xs font-bold ${headingText}`}>{item.question}</dt>
                    <dd className={`text-xs leading-relaxed ${mutedText}`}>{item.answer}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {activeTab === 'feedback' && <FeedbackTab isLight={isLight} themeClasses={themeClasses} />}
        </div>

        {/* Footer */}
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          leftInfo={
            <span className={`hidden sm:flex items-center gap-1.5 text-xs ${themeClasses.textMuted}`}>
              <kbd className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] border ${themeClasses.cardBg} ${themeClasses.border}`}>
                ?
              </kbd>
              <span>キーでいつでもこの画面を開けます</span>
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  );
};

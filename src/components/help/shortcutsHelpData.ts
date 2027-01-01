import { ShortcutActionId } from '../../types';

export type ShortcutCategoryId = 'mouse' | 'tools' | 'drawing' | 'view' | 'nav' | 'edit' | 'modal';

export interface ShortcutItem {
  keys: string[];
  description: string;
  category: ShortcutCategoryId;
  actionId?: ShortcutActionId;
  dynamicId?: 'nudge' | 'pan_hold' | 'shift_confirm' | 'redo_alt';
}

export const BASE_SHORTCUTS: ShortcutItem[] = [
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
  { keys: ['C'], actionId: 'toggle_node_type', description: 'ペン描画中は直前の頂点の角・曲線を切り替え / ノード選択中はスムーズとコーナーを切り替え', category: 'drawing' },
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

export const SHORTCUT_CATEGORIES: { id: 'all' | ShortcutCategoryId; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'mouse', label: 'マウス・ホイール' },
  { id: 'tools', label: 'ツール' },
  { id: 'drawing', label: '描画・編集' },
  { id: 'view', label: '表示・ズーム' },
  { id: 'nav', label: '文字移動' },
  { id: 'edit', label: '履歴・保存' },
  { id: 'modal', label: '各画面内' },
];

export const FEATURE_ITEMS = [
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

export const FAQ_ITEMS = [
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

export type HelpMainTab = 'tutorial' | 'glossary' | 'features' | 'shortcuts' | 'faq' | 'feedback';

export const HELP_TABS: { id: HelpMainTab; label: string; mobileLabel?: string }[] = [
  { id: 'tutorial', label: '操作手順' },
  { id: 'glossary', label: '用語辞典' },
  { id: 'features', label: '機能一覧' },
  { id: 'shortcuts', label: 'ショートカット' },
  { id: 'faq', label: 'よくある質問' },
  { id: 'feedback', label: '不具合報告' },
];

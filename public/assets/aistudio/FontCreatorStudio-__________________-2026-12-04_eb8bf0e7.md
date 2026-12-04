# FontCreatorStudio ワークスペース省スペース化プラン検証

- 対象ドキュメント：`~/workspace/user/files/implementation_plan.md`（ワークスペース省スペース化・キャンバス障害UI解消・操作不具合修正プラン）
- 対象リポジトリ：`~/workspace/_tmp/fcs`、HEAD `71579e1`（直前にpull済み）
- 検証日：2026-12-04
- 検証方法：該当コードを grep/rg とファイル読みで直接確認した。コミットメッセージだけを根拠にしていない。新しいコミット `759eb57`（version 0.2.0）と `71579e1`（modal state handling）は `git show` で確認し、担当範囲のファイルへの構造的な変更がないことを確認した。画面での動作確認はできないため、以下はすべてコード上の数値・条件分岐からの判断である。

## 集計

検証した項目は23件。判定は次のとおりだ。

| 判定 | 件数 |
| :--- | :---: |
| 解決済み | 9 |
| 部分的 | 14 |
| 未解決 | 0 |

未解決の項目はない。ただし部分的な項目が14件あり、計画どおりになっていない点が残る。なお「確定事項1」と「キャンバス上オーバーレイの扱い（常時表示ゼロ）」は内容が重なるため、両方を数えている。

対象外の注意：`~/workspace/user/files/implementation_plan__1.md` は別文書（自動化・フォント調整の点検プラン）であり、今回の検証対象ではない。

---

## 確定事項1〜3

### 確定事項1：キャンバス上オーバーレイの完全撤廃 — 解決済み

- `src/components/GlyphCanvas.tsx` L1473：外枠は `w-full h-full flex flex-col`。L1590：キャンバス領域は `relative flex-1 min-h-0 w-full overflow-hidden` の別要素。L1863：`CanvasStatusBar` はキャンバス要素の兄弟としてキャンバス直下に配置され、直前に「External Docked CAD Status Bar (never overlaps SVG stage)」とある。
- ガイド凡例ボタンは `src/components/canvas/overlays/CanvasStatusBar.tsx` L501〜515（デスクトップ）と L659〜669（モバイル）にあり、キャンバス上にはない。ズーム操作も同ファイル L528（縮小）、L544（拡大）など下部バー内にある。座標表示も同ファイル L240 の `StatusHoverCoordinates`（L700〜）で、下部バー内の表示である。
- 折り畳み再開ピルは `src/components/canvas/overlays/CanvasSubToolbar.tsx` L504〜537。格納時はキャンバス上のピルではなく `h-7 border-b` のドック化された細い帯で、再展開ボタンは L537 の「ツール詳細」（`title="サブツールバーを展開"`）である。キャンバス上に `absolute` のピルは存在しない。

### 確定事項2：ヘッダー・サブバーの超コンパクト化とメニュー集約 — 部分的

- ヘッダーは40px（`src/components/Header.tsx:169`）、サブツールバーは36px（`CanvasSubToolbar.tsx` L243 `min-h-9`）、「ツール」メニューへの集約は解決済み（下記「決定3」参照）。
- 欠けている点：ヘッダーに「保存」の直接ボタンがない（下記「上部ヘッダー」参照）。サブツールバーの格納時は28pxの帯が残り、再展開の入口がヘッダー／左ツールバーにない（下記「サブツールバー」参照）。

### 確定事項3：全4領域のボタン不具合を網羅的に点検・修正 — 部分的

- 重点点検 A〜D の10項目のうち、解決済みは A-1、A-2、C-1、C-2、D-2 の5項目。部分的は A-3、B-1、B-2、D-1、D-3 の5項目。したがって確定事項3全体は部分的である。

---

## 省スペース化レイアウト設計の表

### 上部ヘッダー（高さ40px） — 部分的

- 高さは仕様通り。`src/components/Header.tsx:169` で `min-h-[40px] h-[calc(2.5rem+env(safe-area-inset-top,0px))]` と指定され、デスクトップで40pxになる。
- 残っている操作：戻る／進む（L250〜279 の Undo/Redo グループ）、ロック（L230〜267、`btn-header-lock-glyph`）、書き出し（L427〜440 の「フォント出力」ボタン）、ドロワー開閉（文字一覧 L185〜199、部首 L310〜323、メトリクス L364〜379）、タイトル＋文字情報（L207〜228）。
- 欠けている点：計画が最重要操作に挙げる「保存」の直接ボタンがヘッダーにない。`Header.tsx` 内の「保存」は `handleSaveProjectJson` をツールメニューへ渡すだけ（L100、L387）で、ヘッダー本体のボタンではない。代わりに自動保存がある（`src/App.tsx:124` に2000msデバウンスの自動保存、`src/App.tsx:1163` の `useProjectStorage`）。手動保存は「ツール」メニュー内の「セーブ保存 (.json)」（`src/components/header/ToolsMenuDropdown.tsx` L462付近）のみ。
- 補足：計画の列挙にない「試し打ち」ボタン（Header.tsx L289〜304）と JIS 進捗ピル（L358〜364）もヘッダーに残っている。

### サブツールバー（高さ36px） — 部分的

- 高さは満たしている。`src/components/canvas/overlays/CanvasSubToolbar.tsx` L243：展開時の外枠は `min-h-9 py-0.5`（`min-h-9` = 36px）で、ボタン類は `h-7`（28px）に収まる。
- 格納時にキャンバス上へピルは浮かない。格納時は L507 の `h-7`（28px）の帯が通常フロー内に残るだけで、absolute 配置やキャンバス上の浮動要素ではない。再展開ボタンは同帯内の L537-542「ツール詳細」ボタンである。これは計画書 B-2 の「サブバー跡地の極小スリットバー」の選択肢に当たる。
- 欠けている点：
  - 再展開の入口が、計画書の表の指定（「上部バー右端またはツールバー側の小型トグル」）にない。`Header.tsx` と `ToolBar.tsx` に `showSubToolbar`／サブツールバー切替の記述はなく、入口は格納帯自身だけである。
  - 格納帯が28pxの高さを常に占有する。計画書の図の「格納時は0px」にはなっていない。
  - L263 のスクロール帯は `xl:overflow-visible xl:flex-wrap` を含むため、幅1280px以上では折り返して2行になり、高さが36pxを超えうる。

### 統合下部ユーティリティバー（高さ32px・3区分） — 部分的

- 外枠は `src/components/canvas/overlays/CanvasStatusBar.tsx:171` で `h-10 sm:h-8`（デスクトップ32px）で、デスクトップ用（L193〜565）とモバイル用（L567〜712）の2レイアウトを持つ。3区分の配置はあるが、内容が計画と一部異なる。
- 左（L194〜228）：未作図ジャンプ（前／次、SkipBack／SkipForward）、パス数、ロックバッジがある。ただし計画の「前後グリフ送り」がない。`onSelectPrevGlyph`／`onSelectNextGlyph` は props として受け取っている（L45-46）が、描画部分で一度も使われていない。「進捗」表示もドックバー内にない（進捗はヘッダーの `ProgressSummaryPill` にある）。
- 中央（L230〜344）：選択中ツール名、座標（`StatusHoverCoordinates`、L703-714）、ノード簡潔操作（角⇄曲線・削除、L287-326）、ツール別ヒントがある。計画通り。ただし中央部は `overflow-x-auto`（L230）で、狭い幅では横スクロールする。
- 右（L346〜565）：ズーム（L526-560）、ガイド凡例トグル（L505-522）、パームリジェクション、下絵濃淡、グリフ比較、集中モードがある。ただし計画の「スナップ」「方眼設定」「輪郭表示」トグルがない。`isOutlineMode`／`setOutlineOnly` は props として受け取っている（L74-75）が、描画部分で一度も使われていない。スナップと方眼の操作はドックバーではなく `ToolBar.tsx:341` の「Desktop View & Snapping Toggles」側にある。
- 重複：ドックバー内に同じ機能の重複は見当たらない。ただし旧 `AppBottomBar.tsx` がファイルとして残っている（下記「決定1」参照）。

### 左右サイドドロワー（文字一覧264px・メトリクス256px・部首320px） — 部分的

- 文字一覧：デフォルト幅は画面幅で変わる。`src/components/glyphgrid/useGlyphGridFilter.ts:116-121` の `getDefaultSidebarWidth` は1280px以上で304、未満で264を返す。1280px未満では仕様通りだが、1280px以上では304pxになり仕様（264px）を超える。幅プリセットは244／304／420（`src/components/GlyphGrid.tsx:337-368`）。リサイズ可能で、ダブルクリックで初期値に戻る（GlyphGrid.tsx:280-283）。
- メトリクス：非オーバーレイ時は `src/App.tsx:963-965` で `w-64 xl:w-72`（256px、xl以上は288px）。既定の256pxは仕様通りだが、xl以上では288pxになる。オーバーレイ時は `sm:w-80`（320px）。
- 部首：`src/components/radicals/useRadicalsResize.ts:7-12` の `getDefaultRadicalsWidth` は1280px以上で352、未満で320を返す。1280px未満では仕様通りだが、1280px以上では352pxになる。幅プリセットは288／352／480（`src/components/RadicalsDrawer.tsx:796-823`）。
- 内部のコンパクト化は確認できた。文字一覧の見出し行は `px-2 py-1.5`（GlyphGrid.tsx:296付近）、部首ドロワーの見出し行は `px-2.5 py-1.5`（RadicalsDrawer.tsx:888）、メトリクスパネルは見出し `px-2.5 py-2`、タブ `px-2 py-1`、本文 `p-2`（`src/components/metrics/MetricsPanel.tsx:440,478,512`）。いずれも小さい余白になっている。

### ツール別サブオプション — 部分的

- ペンツールに実際の「ベジェ／直線」切替が表示されている（`src/components/canvas/subtoolbars/PenSubToolbar.tsx` L48-82、「曲線(ベジェ)」「直線(角)」）。
- ラベルはおおむね簡潔な定型表記である。ブラシ：`BrushSubToolbar.tsx`「筆圧：高／標準／弱／OFF」「直線」「手ブレ：強／標準／弱／OFF」「直線補正」。消しゴム：`EraserSubToolbar.tsx`「消しゴム／部分削り／アンカー消去」。ノード：`NodeAndShapeSubToolbar.tsx`「形状優先／選択のみ／詳細」「角 ⇄ 曲線」。ペン：「線幅：」「端：丸」など。
- 1行への収まりは完全ではない。帯は `CanvasSubToolbar.tsx` L263 の `overflow-x-auto` で1行＋横スクロールを基本とするが、幅1280px以上では `xl:overflow-visible xl:flex-wrap` により折り返して2行になりうる。また選択帯の長いラベル（「重なり白抜き解消」「部首パーツに登録」「線輪郭化(36px)」）と、ペンの「線で確定(36px)」「閉じて確定」が残っており、ラベルの統一は途上である。

---

## キャンバス上オーバーレイの扱い

### 常時表示・待機系オーバーレイをゼロに — 解決済み

- 内容は「確定事項1」と同じ。ガイド凡例ボタン、ズームバー、座標ピル、折り畳み再開ピルはすべて外部バーへ移動し、キャンバス上から撤去されている。根拠は「確定事項1」のとおり。

### 一時的フィードバックのみの例外 — 部分的

例外として認められた3種は、コードどおり最小寸法で維持されている。

- モバイル専用フォーカス終了ボタン：`src/components/canvas/overlays/CanvasFloatingOverlays.tsx` L286〜310。`isMobileFocusMode &&` かつ `sm:hidden absolute top-2 right-2` で、画面右上の小型バー（戻る・進む・「完了」）である。
- 下絵調整モード起動中のみのコンテキストHUD：`src/components/canvas/overlays/TraceAdjustFloatingHud.tsx` L33 で `if (toolMode !== 'trace_adjust') return null;` とあり、起動中のみ表示される。配置は同ファイル L37 の `absolute top-7 sm:top-8 left-1/2` である。
- 操作トースト：`src/components/canvas/overlays/CanvasToastNotification.tsx` L12 で `absolute bottom-12 right-2` の小型表示。`src/components/GlyphCanvas.tsx` L335〜348 で `setTimeout` 3200ms 後に消去される。

欠けている点（「部分的」とする理由）：

- 計画の例外一覧にないキャンバス上オーバーレイが残っている。`CanvasFloatingOverlays.tsx` L319〜の手のひらツール表示（`toolMode === 'hand' || isSpacePressed` のとき `absolute top-2 left-2` に常時表示）、L354〜のペン作図中HUD（`toolMode === 'pen' && activePenContour` のとき `absolute` で下部または上部に表示され、確定・取消など複数のボタンを含む）、L489 の `CanvasTouchLoupe`（タッチ拡大鏡）である。これらは一時的フィードバックの範囲を超えるか、少なくとも計画が列挙した3種の例外には含まれていない。手のひら表示は `pointer-events-none` だが、視覚的にはキャンバス上に重なる。
- 下絵HUD自体も `max-w-[96vw]` で折り返し表示される幅広のバーであり、「最小寸法」の範囲内かは画面確認なしでは断定できない。

---

## 決定1〜3

### 決定1：浮動ステータスバーと最下部ナビバーの単一ドックバー統合 — 解決済み

- `CanvasStatusBar` はキャンバス外に配置されている。`src/components/GlyphCanvas.tsx:1473` のルートは `flex flex-col` で、キャンバス領域（`flex-1`、L1590）の後に `CanvasStatusBar` が兄弟要素として描画される（L1863、コメント「External Docked CAD Status Bar (never overlaps SVG stage)」）。SVG ステージに重なる配置ではない。
- デスクトップは1行32px（`sm:h-8`、CanvasStatusBar.tsx:171）。モバイルは `h-10`（40px）の別レイアウト。
- 旧 `src/components/navigation/AppBottomBar.tsx`（高さ `h-9`、前後送り・未作図ジャンプ・Undo/Redo を持つ）はファイルとして残っているが、`src/App.tsx` と `src/components/GlyphCanvas.tsx` からの参照はなく、描画されていない。`src/components/navigation/index.ts:1` からの再エクスポートのみが残る。機能上の二重バーは解消されているが、未使用ファイルの削除は行われていない。

### 決定2：重複ボタンの整理と配置ルールの一貫化 — 部分的

照準トグル：

- 下部バーの二重配置は削除されている（`CanvasStatusBar.tsx` に照準トグルはない）。
- 左ツールバーへの集約はある。`src/components/toolbar/ViewToolButtons.tsx` L158〜173 が照準トグルである。
- ただし「モバイル補助メニュー」への集約は、文字どおりの `MobileAuxMenuDrawer.tsx` には存在しない。同ファイル内に `showCursorCrosshair` の記述はなく、照準トグルはない。モバイル側の照準トグルは `src/components/toolbar/MobileGridMenuSheet.tsx` L459〜471（「照準ポインター」）にある。これはツールバーから開く方眼設定シートであり、補助メニュー（`MobileAuxMenuDrawer`）とは別の UI である。ほかにキーボードショートカット `H` による切替が `src/components/canvas/hooks/useCanvasShortcuts.ts` L337〜にある。したがって「左ツールバーとモバイル補助メニューのみ」という配置ルールは、モバイル側の置き場所が計画の名称と一致していない。

全消去（クリア）：

- 消しゴムサブバーへの集約はある。`src/components/canvas/subtoolbars/EraserSubToolbar.tsx` L144〜152 に「文字を全クリア」ボタン（`handleClearAll`、`title="この文字のすべての輪郭を一括消去 (Ctrl+Zで取り消し可能)"`）がある。
- ヘッダー「ツール」メニューへの集約はない。`src/components/header/ToolsMenuDropdown.tsx` 内に全消去・クリアの項目は存在しない。ただし計画は「消しゴムサブバーまたはヘッダー『ツール』メニュー内へ集約」なので、消しゴムサブバー側が満たされていればこの選択肢は満たされる。
- ただし全消去はモバイル補助メニューにも残っている。`src/components/canvas/overlays/MobileAuxMenuDrawer.tsx` L417〜424 に「全パス消去」ボタン（`handleClearAllContours`）がある。ドロワーを開く必要があるため誤タップしやすい位置ではないが、集約先が消しゴムサブバー1か所ではない。

ガイド凡例：

- 統合下部バーのボタンからポップオーバーで開閉する方式になっている（下記 A-2 参照）。ただしデスクトップ版では凡例ボタン（`CanvasStatusBar.tsx` L501）の右側に区切り線とズーム操作群（L528〜）が続くため、厳密には「右端ボタン」ではなく右側グループ内のボタンである。モバイル版では凡例ボタン（L659）の右に倍率・全体表示・幅ボタンが並ぶ。機能上の問題はないが、配置の表現と完全には一致しない。

### 決定3：低頻度ヘッダー操作のドロップダウン集約 — 解決済み

`src/components/header/ToolsMenuDropdown.tsx` に3カテゴリがあり、計画の対象がすべて格納されている。

- 「作字・編集ツール」（L260〜）：下絵トレース（L311〜323、`onOpenTraceModal`）、ピクセルフォント、部首スタジオ、カスタムペン、SVGインポート。
- 「自動化・フォント調整」（L331〜）：サイズ・太さ統一＝一括生成（L360〜375）、グリフ比較＝文字比較（L405〜420）、JIS規格進捗（L450〜465、`openModal('jisProgress')`）。
- 「ファイル・設定」（L475〜）：ショートカット・操作ガイド＝操作ヘルプ（L511〜522）、フォント読込、セーブ読込／保存、フォント情報、保存管理。
- 各項目は `ToolMenuCard` または小ボタンで、クリック時に `onClose()` してメニューを閉じる。ヘッダー本体にこれらの低頻度操作の直接ボタンは残っていない。

---

## 重点点検・修正 A〜D

### A-1：方眼サイズポップオーバーが見切れて開かない問題 — 解決済み

- 方眼設定ポップオーバーは `src/components/toolbar/DesktopGridMenuPopover.tsx` L54〜63 で `createPortal(..., document.body)` により描画され、ルート要素は `fixed`（`z-50`）で、`style` に `top: anchorTop` と `maxHeight: calc(100dvh - anchorTop - 16px)` が指定されている。親コンテナのスクロール指定の影響を受けない位置にある。
- 基準位置は `src/components/ToolBar.tsx` L173〜199 の `calculateAnchor` で算出され、ビューポート内に収まるよう `Math.min(rect.top - 16, vh - 320)` などでクランプされている。`ToolBar.tsx` L302〜303 のツールバー本体には `overflow-y-auto overflow-x-hidden`（縦配置時）や `overflow-x-auto`（横配置時）があるが、ポップオーバーはポータルで body 直下に出るため、この指定による縦方向の切り落としは起きない構造である。
- なお、計画が想定した「下部バーの方眼サイズポップオーバー」自体は存在しない。方眼設定は左ツールバーからのポップオーバーと、モバイル用ボトムシート（`MobileGridMenuSheet`）、および `src/components/canvas/overlays/GuidesAndGridModal.tsx` L136〜137 の `createPortal` による `fixed inset-0 z-[60]` のモーダルに移っている。つまり見切れの原因だった下部バー内の配置そのものがなくなっている。
- 補足：ポップオーバー内部は `overflow-y-auto` で自前スクロールする。画面での実際の表示位置は未確認である。

### A-2：ガイド凡例ボタンが機能しない／キャンバスを塞ぐ問題 — 解決済み

- 統合下部バーへの常設ボタン：`src/components/canvas/overlays/CanvasStatusBar.tsx` L501〜515（デスクトップ）と L659〜669（モバイル）。どちらも `showGuideAssist` の値にかかわらず常に描画され、`onClick={() => handleToggleGuideAssist(!showGuideAssist)}` で開閉する。表示フラグが偽のときにボタン自体が消える条件分岐はない。`showGuideAssist` が真のときは `bg-emerald-600 text-white`、偽のときは通常色となり、状態が色で反映される。
- ポップオーバーのアンカー：`src/components/canvas/overlays/GuideAssistOverlay.tsx` L33 で `absolute bottom-full mb-1.5 right-0 sm:right-2 z-50`。親である `CanvasStatusBar` のルート（同ファイル L171）は `relative w-full h-10 sm:h-8 border-t shrink-0 ... overflow-visible` のため、凡例はドックバーの直上に開き、キャンバス右上を塞ぐ配置ではない。幅は `sm:w-[340px]`、`max-h-[65dvh] overflow-y-auto` のコンパクトなカードである。
- 注意点：凡例カード自体は `GuideAssistOverlay.tsx` L29 の `if (!showGuideAssist) return null;` と、`CanvasStatusBar.tsx` L174 の `{showGuideAssist && (<GuideAssistOverlay ... />)}` で、閉じているときは描画されない。これはポップオーバーとして通常の開閉挙動であり、計画が問題とした「ボタンが描画されない」こととは別である。ボタンは常設されているため、この点は解決済みと判定する。

### A-3：重複・不要コントロールの解消 — 部分的

解決している点：

- 照準ボタンの二重表示は下部バーから撤去されている。`CanvasStatusBar.tsx` に照準トグルボタンはない。L285 の `Crosshair` はアイコンのみの表示（ノード選択数の横の装飾）で、ボタンではない。
- 1クリック応答は統一されている。スナップ切替は `src/components/toolbar/ViewToolButtons.tsx` L109（`setGridSettings((s) => ({ ...s, snapToGrid: !s.snapToGrid }))`）、照準切替は同ファイル L158〜173、輪郭表示は `src/components/canvas/subtoolbars/ViewControlsSubToolbar.tsx` L176〜（`setOutlineOnly(next)`＋トースト）、ズームは `CanvasStatusBar.tsx` L528〜544（`handleZoomStep`／`resetView` の直接呼び出し）で、いずれも即時反映である。
- 状態反映の色はある。`ViewToolButtons.tsx` では有効時に `themeClasses.activeTool`、無効時に `themeClasses.activeToolHover`。`DesktopGridMenuPopover.tsx` L133〜（スナップ）や `MobileGridMenuSheet.tsx` L459〜（照準）では有効時に `bg-emerald-600 text-white`、無効時に `bg-stone-50` などである。方眼ポップオーバー内では ON／OFF の文字表示もある。

欠けている点（「部分的」とする理由）：

- アクセシビリティ属性が統一されていない。担当範囲のコード全体で `aria-pressed` を検索した結果、付いているのは拡大鏡トグル（`CanvasFloatingOverlays.tsx` L414、`MobileAuxMenuDrawer.tsx` L310）と消しゴム直線モード（`EraserSubToolbar.tsx` L74）のみである。スナップ・照準・輪郭表示・方眼表示の各トグル（`ViewToolButtons.tsx`、`DesktopGridMenuPopover.tsx`、`MobileGridMenuSheet.tsx`、`ViewControlsSubToolbar.tsx`、`GuidesAndGridModal.tsx`）には `aria-pressed` がない。`title` 属性による説明はあるが、計画が求める「アクセシビリティ属性・アクティブ強調色」のうち属性側が満たされていない。
- スナップ・輪郭表示の配置は1か所に集約されておらず、左ツールバー、方眼ポップオーバー、モバイル用シート、ガイド設定モーダル、サブツールバーと複数箇所に同じトグルが残る。いずれも同一の `gridSettings`／`isOutlineMode` を共有するため状態の食い違いはないが、重複そのものは解消されていない。

### B-1：左右スクロールボタン（< / >）出現時のレイアウト跳ね上がり — 部分的

- 配置構造は対策通りである。左ボタンは `CanvasSubToolbar.tsx` L246-258 でスクロールコンテナ（L263 の `overflow-x-auto` の div）の前の兄弟要素、右ボタンは L419-433 でスクロールコンテナの後の右端固定 div 内にあり、どちらもスクロールコンテナの外側である。コンテナ内に `sticky` のボタンはない。
- しかし利用不可時の扱いが仕様通りではない。L246 `{subToolbarCanScrollLeft && (...)}`、L419 `{subToolbarCanScrollRight && (...)}` と条件付き描画になっており、不可時はボタンがアンマウントされて領域が消える。「領域を維持したまま淡色非活性表示」にはなっていない。
- そのため、スクロール開始で `scrollLeft > 6` になった瞬間に左ボタン（`w-6` = 24px + `gap-1`）が出現し、中央の帯が右へ押し出される。報告された「24px右へ押し出される」問題は、発生タイミングが変わっただけで解消されていない。

### B-2：折りたたみ・全消去ボタンの押し出し消失 — 部分的

- 格納ボタンは画面外へ逃げない。`CanvasSubToolbar.tsx` L493-500 の折りたたみボタン（ChevronUp）は、スクロールコンテナ外の右端固定 div（`shrink-0`）内にあり、横幅不足でも残る。
- 格納後の再展開もキャンバス外である。L507-543 の `h-7` 格納帯は通常フロー内の帯で、キャンバス上にピルを置かない。B-2 の「サブバー跡地の極小スリットバー」の選択肢に当たる。
- 欠けている点：3分割フレックス構造になっていない。左側の「ツール名・モードバッジ」に当たる固定領域が存在しない。左側の `ViewControlsSubToolbar` と各ツールオプションは、L263 のスクロール可能な中央 div の内側にあり、横スクロールで流れ去る。中央の `SelectionSubToolbar` も同じスクロール div 内である。固定されているのは右端の操作群だけである。

### C-1：メニューのイベント伝播・見切れ不具合 — 解決済み

- ヘッダーの横スクロール指定はない。`Header.tsx:169` は `overflow-visible` で、`overflow-x-auto` は Header.tsx と `src/components/header/*.tsx` に存在しない（ドロップダウン内は縦スクロール `overflow-y-auto` のみ、ToolsMenuDropdown.tsx L155、ThemeMenuDropdown.tsx L76）。
- クリック外閉じは両メニューで同一の仕組み。`Header.tsx:128〜162` の `useEffect` が `pointerdown` リスナーで `toolsMenuRef`／`themeMenuRef` と `toolsPanelRef`／`themePanelRef` の外側クリックを判定し、両メニューを閉じる。Escape 時のフォーカス復帰は `759eb57` で追加された（L137〜150）。
- 伝播制御も両メニューで同一。ツールメニューのパネルは `ToolsMenuDropdown.tsx:149-150`、テーマメニューのパネルは `ThemeMenuDropdown.tsx:58-59` で `onPointerDown`／`onTouchStart` に `e.stopPropagation()` を設定。両メニューともポータル描画で、背景の固定バックドロップの `onClick={onClose}` もある（ToolsMenuDropdown.tsx L145、ThemeMenuDropdown.tsx L54）。背景の暗さだけ異なる（ツール `bg-black/75`、テーマ `bg-black/40`）が、動作上の差はない。
- 注記：`CanvasStatusBar.tsx:230` と `:568` に `overflow-x-auto` が残るが、これは下部ドックバー中央部のもので、ヘッダーの対象外である。

### C-2：グリフロック（編集保護）とキャンバスの不整合 — 解決済み

ロック中の遮断とトーストが、計画書の挙げる全経路で確認できた。

- クリック描画開始前：`src/components/canvas/hooks/useCanvasPointerDispatcher.ts` L846-849。`isGlyphLocked` かつ pen / brush / eraser / 図形ツールの場合、描画ポインタの設定前に `showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます')` を出して return する。ブラシ・ペン点打ちはここで開始できない。
- ノードドラッグ：`src/hooks/useNodeEditing.ts` L287-292（ノード掴み）、L331-336・L358-364（ハンドル掴み）、L400-405、L448-451（線上への頂点挿入）。いずれもロック時はセッションを作らず `nodeDragSessionRef.current = null` にし、同じトーストを出す。`handleNodeDragEnd` の L502 もロック時は false を返す。
- 確定時：`src/components/canvas/hooks/usePenTool.ts` L117-124。`handleFinishPenContour` はロック時に確定せず、作図中パスを破棄してトーストを出す。
- 全消去：`src/components/canvas/hooks/useCanvasContourActions.ts` L111-115。`handleClearAllContours` は確認ダイアログの前にロック検査とトーストを行う。
- オートスペーシング：`src/hooks/useGlyphActions.ts` L148-152。`handleAutoSpaceCurrentGlyph` は `currentGlyph.locked` 時にトーストを出して return する。
- 貼り付け：同ファイル L597-601。`handlePasteClipboardContours` はロック時にトーストを出して return する。
- 部首挿入：同ファイル L814-819。`handleInsertRadical` は `currentGlyphRef.current?.locked || currentGlyph.locked` 時にトーストを出して return する。
- その他の変形系も `src/components/canvas/hooks/useContourTransforms.ts` L84-88 の `blockIfLocked`、`src/components/canvas/hooks/useTransformSession.ts` L91、ショートカット側 `src/components/canvas/hooks/useCanvasShortcuts.ts` L177・L321・L388・L395・L403・L411・L420 で遮断されている。
- 注意点として、トースト文言が2系統（「編集ロック中です」と「この文字は編集ロックされています」）あるが、機能上の欠落ではない。なおディスパッチャのガードは `trace_adjust` と `ruler` の分岐の後にあるが、定規からの線作成は `useCanvasContourActions.ts` L74 で別途ロック検査がある。

### D-1：ペンツールのモード切替未結線とツール切替時の競合 — 部分的

- 切替ボタンは実装され、頂点生成へ接続されている。`src/components/canvas/subtoolbars/PenSubToolbar.tsx` L48-82 に「曲線(ベジェ)／直線(角)」ボタンがあり、`setPenMode` を呼ぶ。状態は `src/components/canvas/hooks/useCanvasLocalPrefs.ts` L41（`useState<'bezier' | 'corner'>('bezier')`）。結線先は `useCanvasPointerDispatcher.ts` L1506（`penMode === 'corner'` ならハンドルドラッグを即 return）と L2049（`penMode === 'corner'` またはドラッグなしなら角頂点として確定）である。
- ツール切替時の自動確定への一本化も確認できた。`src/components/canvas/hooks/useToolModeCleanup.ts` L100付近：`toolMode !== 'pen'` のとき、作図中パスが2点以上なら `finalizePenContour()` を呼び、その後 `setActivePenContour(null)` する。`src/components/GlyphCanvas.tsx` L1269 で `finalizePenContour: () => handleFinishPenContour(false)` と結線されている。クリーンアップ内に強制破棄との競合はなく、`usePenTool.ts` L238-240 のコメントも単一ライフサイクルである旨を述べている。1点だけのパスの破棄は、2点未満ではパスにならないためのものである。
- 欠けている点：パス閉じ時のハンドル補正が、閉じる経路によって違う。キャンバス上で始点をクリックして閉じる経路では、`useCanvasPointerDispatcher.ts` L1975-2012 で始点の `handleOut` を反転して `handleIn` を補い、終点の `handleIn` を反転して `handleOut` を補う（ドラッグしていない場合、smooth／symmetric の場合のみ）。しかし「閉じて確定」ボタン（`PenSubToolbar.tsx` L104）や C キー（`useCanvasShortcuts.ts` L392）が呼ぶ `handleFinishPenContour(true)`（`usePenTool.ts` L205-211）は `closed: true` を付けるだけで、ハンドルの鏡像補正をしない。ボタン・キー経路で閉じたパスは接線整合の補正を受けない。

### D-2：ノードツールの「角⇄曲線」ボタンが複数選択に対応していない問題 — 解決済み

- `src/components/canvas/subtoolbars/NodeAndShapeSubToolbar.tsx` L117-124：`selectedNodeCount > 1` のとき `handleToggleNodeType(undefined, undefined)` を呼び、単一選択のときだけ `(selectedContourId, selectedNodeId)` を渡す。ボタンには複数選択時に `({selectedNodeCount}点)` と表示される（L128-130）。
- 受け側 `src/hooks/useNodeEditing.ts` L799-820：`nodeId` が未指定の場合、`selectedNodeIds` が空でなければその全件を対象にする。その後、全対象頂点を走査して型変換する（L829以降）。
- 同じ呼び分けは下部バーの `src/components/canvas/overlays/CanvasStatusBar.tsx` L295・L630 と、C キーのショートカット（`useCanvasShortcuts.ts` L399、引数なし呼び出し）でも行われている。単一選択IDのみを渡す問題は、このボタンについては解消されている。なお、型が混在する複数選択では最初の対象頂点の型を基準に全頂点を同じ方向へ変換するが、これは一括変換として一貫した挙動である。

### D-3：選択ツール・図形ツール関連のサブオプション調整 — 部分的

- 条件を満たさない場合のフィードバックがない。`src/components/canvas/subtoolbars/SelectionSubToolbar.tsx` では、整列ボタン群は `selectedContourIds.length >= 2` の場合にだけ描画され、均等配置は `>= 3`、型抜き・交差は `>= 2` の場合にだけ描画される。条件を満たさないときはボタンが非表示になるだけで、無効化ボタン＋理由付きツールチップは存在しない。整列ボタンの `title` は「左揃え」など機能名のみである。
- ハンドラ側には均等配置のトーストがあるが、UI から到達できない。`src/components/canvas/hooks/useContourTransforms.ts` L594-600 の `handleDistributeSelected` は3個未満で「等間隔分布には3つ以上のパスが必要です」を出すが、ボタン自体が3個未満では描画されないため、このトーストはサブツールバー経路では表示されない。整列の `handleAlignSelected`（同 L582-590）は0個のときに無言で return する。
- アイコン＋簡潔ラベルへの整理はおおむね進んでいる。反転・複製・削除・斜体はアイコンのみ（`min-w-[30px] min-h-[30px]`）、回転は「45°」「90°」、スムーズ・角化・曲線化・全角中央・等間隔H/V は短いラベルである。ただし長いラベルが残る。「重なり白抜き解消／合体・白抜き解消」「部首パーツに登録」「線輪郭化(36px)」、および「描画開始で選択解除」のバッジである。

---

## ビジュアル方針（Zero-Pill・等幅数字）

### 装飾ピルの排除（Zero-Pill Discipline） — 解決済み（対象範囲内）

- grep の結果：`Header.tsx`、`ToolBar.tsx`、`CanvasStatusBar.tsx`、`CanvasSubToolbar.tsx` に `rounded-full` は0件。ヘッダーとドックバーのボタンは `rounded-md`／`rounded`（4px〜6px相当）の矩形・小角丸で統一されている（例：Header.tsx L189 `rounded-md`、CanvasStatusBar.tsx L534 `rounded`）。進捗ピルも `rounded-md`（`src/components/progress/ProgressSummaryPill.tsx:29`）。
- 注記：リポジトリ全体では `rounded-full` が多数残るが、ツールバー上のカプセルボタンではない。用途は、状態ドット（`GlyphGridCard.tsx:226` など）、プログレスバーのバー本体（`JisProgressDashboardModal.tsx:278-346`）、トグルスイッチのつまみ（`penpresets/Controls.tsx:115-120`）、モバイル用シートの閉じるボタン類（`MobileSelectionActionBar.tsx:57-99`、丸形アイコンボタン）、トースト（`CanvasTouchLoupe.tsx:318`、`CanvasToastNotification.tsx:18`）である。計画の対象は「ツールバー上の丸薬型カプセルボタン」であり、その範囲では残存はない。

### 等幅数字（tabular-nums） — 解決済み

- 定義：`src/index.css:163-164` で `.tabular-nums { font-variant-numeric: tabular-nums; }` が定義されている。
- 座標：`CanvasStatusBar.tsx:703`（`StatusHoverCoordinates`、X/Y 表示）。
- 倍率：`CanvasStatusBar.tsx:534`（デスクトップのズーム％ボタン）、`:674`（モバイルのズーム％ボタン）。
- 太さ：`src/components/canvas/subtoolbars/BrushSubToolbar.tsx:62,117`（ブラシ幅 px 表示）、`EraserSubToolbar.tsx:109`（消しゴム幅）。
- 進捗率：`src/components/progress/ProgressSummaryPill.tsx:45,60`（JIS 達成率の数値）。
- その他：パス数（CanvasStatusBar.tsx:214）、選択ノード数（:287）、スタイラス筆圧（:403）、ヘッダーの文字情報（`Header.tsx:223`）にも適用されている。

---

## 未解決・部分的な項目の一覧

未解決の項目はない。部分的な項目は次の14件である。

| # | 項目 | 欠けている点 |
| :--- | :--- | :--- |
| 1 | 確定事項2（ヘッダー・サブバーの超コンパクト化とメニュー集約） | ヘッダーに保存の直接ボタンがない。サブツールバーの格納帯28pxが残り、再展開入口がヘッダー／左ツールバーにない |
| 2 | 確定事項3（全4領域のボタン不具合を網羅的に点検・修正） | A-3、B-1、B-2、D-1、D-3 が部分的 |
| 3 | 上部ヘッダー（高さ40px） | 保存の直接ボタンがない（自動保存とツールメニュー内の手動保存で代替）。「試し打ち」ボタンと JIS 進捗ピルが計画の列挙外で残る |
| 4 | サブツールバー（高さ36px） | 格納帯28pxが残り「格納時は0px」になっていない。再展開入口がヘッダー／左ツールバーにない。幅1280px以上では折り返して2行になり36pxを超えうる |
| 5 | 統合下部ユーティリティバー（高さ32px・3区分） | 左に前後グリフ送り・進捗表示がない。右にスナップ・方眼設定・輪郭表示トグルがない。対応する props（`onSelectPrevGlyph`／`onSelectNextGlyph`、`isOutlineMode`／`setOutlineOnly`）が渡されているだけで未使用 |
| 6 | 左右サイドドロワー幅（264／256／320px） | 1280px以上では文字一覧304px、メトリクス288px（xl以上）、部首352pxと仕様より広い |
| 7 | ツール別サブオプション | 幅1280px以上で折り返し2行になりうる。「重なり白抜き解消」「部首パーツに登録」「線輪郭化(36px)」「線で確定(36px)」「閉じて確定」など長いラベルが残る |
| 8 | 一時的フィードバックのみの例外 | 手のひらツール表示、ペン作図中HUD、タッチ拡大鏡が例外一覧外でキャンバス上に残る。下絵HUDは `max-w-[96vw]` の幅広バーで最小寸法かは画面確認が必要 |
| 9 | 決定2（重複ボタンの整理） | モバイル側の照準トグルが「モバイル補助メニュー」ではなく方眼設定シート（`MobileGridMenuSheet`）にある。全消去がモバイル補助メニューにも残る。ガイド凡例ボタンは厳密な右端ではなく右側グループ内 |
| 10 | A-3（重複・不要コントロールの解消） | スナップ・照準・輪郭表示・方眼表示のトグルに `aria-pressed` がない。スナップ・輪郭表示のトグルが左ツールバー・方眼ポップオーバー・モバイル用シート・ガイド設定モーダル・サブツールバーと複数箇所に残る |
| 11 | B-1（スクロールボタン出現時の跳ね上がり） | スクロールボタンが条件付き描画（`{subToolbarCanScrollLeft && ...}`）のため、利用不可時は領域が消える。スクロール開始時に左ボタンが出現して中央の帯が24px右へ押し出される問題が残る |
| 12 | B-2（折りたたみ・全消去ボタンの押し出し消失） | 3分割フレックス構造になっていない。左固定のツール名・モードバッジがなく、左側のツール名・オプションはスクロール領域内で流れ去る |
| 13 | D-1（ペンモード切替とツール切替時の競合） | 「閉じて確定」ボタンと C キー経路の `handleFinishPenContour(true)` が `closed: true` を付けるだけで、始点クリック経路にあるハンドルの鏡像補正をしない |
| 14 | D-3（選択・図形ツール関連のサブオプション） | 条件を満たさない場合にボタンが非表示になるだけで、無効化ボタン＋理由付きツールチップがない。整列は0個のときに無言で return する。長いラベルが残る |

## 検証の限界

- 画面での動作確認はしていない。高さpx、ポップオーバーの表示位置、HUD の重なり具合、ボタンのタップ応答は、コード上の数値・条件分岐からの判断である。
- 判定は「提案どおりにコードがなっているか」だけを見たものである。修正は行っていない。

# FontCreatorStudio 自動化・フォント調整プラン検証（2026-12-04）

対象ドキュメント：`~/workspace/user/files/implementation_plan__1.md`（自動化・フォント調整 全10機能 点検結果および改善提案プラン）
対象リポジトリ：`~/workspace/_tmp/fcs`、origin/main、HEAD `71579e1`（`refactor: improve modal state handling and validation`）
検証方法：コード読解のみ。`grep` / `rg` と `muse.read` で該当コードを実際に読んで確認した。コミットメッセージは根拠にしていない。関連する新しいコミット（`759eb57` version 0.2.0、`71579e1`）は `git show` で関係する差分だけ確認した。画面での動作確認はしていないため、描画結果や操作時の挙動は未検証である。コードは変更していない。

## 集計

検証した項目は34件（共通基盤5件＋全10機能の「発見された問題点」29件）。

| 判定 | 件数 |
|---|---|
| 解決済み | 3 |
| 部分的 | 18 |
| 未解決 | 13 |

P0だけの集計：ドキュメントの共通基盤の表で P0 と明示されているのは3件（batchId による原子的一括Undo、ピクセルグリフの描画輪郭解決ヘルパー、ロック保護ガード）。3件とも**部分的**で、解決済みは0件、未解決は0件である。機能別の各問題点には P0〜P2 の範囲表示しかなく、問題点ごとの優先度ラベルはないため、機能別の P0 件数は分けていない。ただし機能別の問題点のうち、データ破損・無言スキップ・ロック破壊に直結するもの（§1-3、§3-2、§5-1 の一括Undoとロック保護、§1-1・§2-2・§4-1・§5-2・§6-3 のピクセル扱い）は、未解決・部分的の一覧で P0 相当として先に並べた。

## 共通基盤の改善

### P0 一括Undoが実際には1文字ずつしか戻らない — 部分的

基盤は存在するが、どのツールにも接続されていない。

- `src/hooks/useUndoRedo.ts:865-990` に `commitAtomicBatch` があり、複数グリフ・IVS・プロジェクト設定を共通の `batchId`（`:877`）と共通の連番でスナップショットする。`handleUndo`（`:1533-1584`）は先頭エントリに `batchId` があれば `undoAtomicBatch`（`:1311-`）で全復元し、なければ1グリフだけ戻す。`redo` も同様（`:1779-`、`2002-2004`）。
- しかし `commitAtomicBatch(` の呼び出し箇所はリポジトリ全体で0件である。`src/App.tsx:1027` で `AppModalsHost` に prop として渡されているが、`src/components/modals/AppModalsHost.tsx` の props 型（`:94-`）にも分割代入にも `commitAtomicBatch` の記述がなく、受け取りも転送もしていない。`src/contexts/ProjectContext.tsx:56,179,682,736` でも公開されているが、呼び出し元はない。
- 各ツールが実際に使うのは `commitBatchHistory`（`useUndoRedo.ts:690-`）で、ループ内でグリフごとに別々の `nextSequence()` を振り（`:731`、IVS は `:792`）、`batchId` を付けない。そのため Undo は最新連番の1グリフだけを戻す。さらに §1（濁点合成）ではホストが `commitBatchHistory` すら渡しておらず、`commitHistory` の1文字ずつループにフォールバックする。§5（品質チェック・診断）もグリフごとの `commitHistory` 経由である。
- したがって「50文字を一括調整した後に Undo しても1文字しか戻らない」という指摘の実行時挙動は、現行コードのまま残っている。

### P0 ピクセル専用グリフの空白表示と不整合 — 部分的

共通ヘルパーは存在し、多くのツールで使われているが、未対応の表示箇所が残る。

- `src/utils/glyphCompletion.ts:41-85` の `resolveSourceContours` は、ベクター輪郭が空でも `pixelData` があれば `pixelGridToContours` で輪郭化する。同ファイル `:88-` の `resolveGlyphContoursForTools` はプロジェクトのメタデータから UPM・ascender・descender を受け取る汎用ラッパーで、コメントに「自動化・プレビュー・診断・比較ツール全体でベクター輪郭およびピクセル専用グリフの描画輪郭解決を統一する」とある。
- 使用箇所：濁点合成（`useGlyphSynthesisState.ts:396,417,484`、`dakutenHelper.ts:589,598,667`）、サイズ統一（`BatchNormalizeModal.tsx:222,233,255,266,350,367`）、ウェイト補間（`WeightInterpolationModal.tsx:183`）、グリフ比較レイヤー（`GlyphComparisonLayer.tsx:42-46`、71579e1 で導入）、サイドベアリング一括調整と自動カーニング計算（`metricsHelper.ts:264,448,455`）、診断（`projectDiagnostics.ts:45`、`quality/checker.ts:110`、ただし後二者は独自のローカル版で、共有ヘルパーへの統一はされていない）、コンパイラ（`compilerCore.ts:468,839`）。
- 残っている未対応箇所：カーニング調整のペア比較 SVG・組版サンプル・サイドベアリングプレビューは `glyph.contours` のみを読み、ピクセル専用グリフは空白になる（`KerningModal.tsx:1124,1140,1166,1181,1223-1249,1506,1529`）。品質チェックのサムネイルも輪郭のみで、ピクセル専用グリフは「未作成」表示になる（`ProjectDiagnosticsPanel.tsx:275-310`、`QualityIssueCard.tsx:37-38`）。グリフ比較モーダルの対象一覧も輪郭のみで抽出するため、ピクセル専用グリフは選択できない（`GlyphCompareModal.tsx:127-130,298`）。JIS進捗のグリッドタイルはシステムフォント表示のみである。
- 呼び出し方の誤りもある。`BatchNormalizeModal.tsx:222` などと `WeightInterpolationModal.tsx:183` は `resolveGlyphContoursForTools(g, project)` とプロジェクト全体を第2引数（`Partial<FontMetadata>`）に渡しているため、`metadata.unitsPerEm` 等が読めず、UPM が 1000 でないプロジェクトでは常に既定値（UPM 1000、ascender 80%、descender -20%）で解像される。第3引数 `pixelFontSettings` も渡されていないためドット形状は既定の `square` 扱いになる。正しい呼び方は `GlyphComparisonLayer.tsx:42-46`（`project.metadata` と `project.pixelFontSettings` を渡す）。UPM 1000 のプロジェクトでは値が一致するため表面化しない。
- なおドキュメントに名前で出る `resolveDisplayContours` というヘルパーは存在しない。実質の共通経路は上記の `resolveSourceContours` / `resolveGlyphContoursForTools` である。

### P0 ロック保護の抜け漏れ — 部分的

共通のロック保護ガードは存在しない。ツールごとの個別判定があるものと、ないものが混在する。

- 判定があるツール：サイズ統一（`BatchNormalizeModal.tsx:242,246,391,408`、フッターとトーストでスキップ件数を表示）、ウェイト補間（`WeightInterpolationModal.tsx:280,294,465,492,596,627,844`、件数表示あり）、濁点・小書き合成（`useGlyphSynthesisState.ts:548,561,615,727`、スキップ件数の常時表示はない）、グリッド整列（`useGridFittingState.ts:164,207`、一括時は `skippedLockedCount` を数えてトースト表示）、カーニング調整のサイドベアリング一括調整（`metricsHelper.ts:275-278` で数えてスキップし、`KerningModal.tsx:682-684,717-718` で件数表示）。
- 判定がないツール：品質チェックの自動修復・一括最適化・ストローク均一化・極値追加とプロジェクト診断（`src/utils/quality/`、`src/utils/projectDiagnostics.ts`、`src/components/quality/`、`src/components/ProjectDiagnosticsPanel.tsx` 全体で `locked` への言及は0件）。ロック済みグリフが無言で変更される。
- `src/components/metrics/MetricsPanel.tsx:179` に `guardLocked` というローカル関数があるが、メトリクス編集用で、一括ツール共通のガードではない。

### P1 出力スケールの不統一と1000 UPM前提の固定値 — 部分的

書き出し本体は統一されているが、2つのプレビューが固定値のままである。

- `src/utils/font/compilerCore.ts:360-365` は `options.scaleFactor` を受け取り、無効な場合のみ 1.35 にフォールバックする。`src/components/ExportModal.tsx:202` は `scaleFactor: effectiveScale` を渡す。`src/components/modals/AppModalsHost.tsx:238-244` はプロジェクト設定から `exportScaleFactor`（ピクセル=1.0、`standard_jp`=1.35、`raw`=1.0、それ以外はカスタム値）を算出する。
- しかし縦書き・合字プレビューは `src/components/openTypeFeatures/OpenTypePreviewPanel.tsx:64-69` で `scaleFactor: isPixel ? 1.0 : 1.35` と固定値を使い、props に `exportScaleFactor` の受け口がない（`:9-16`）。ホストは `OpenTypeFeaturesModal` へ `exportScaleFactor` を渡している（`:679`）が、モーダルは `PaltMetricsPanel` へだけ渡し（`OpenTypeFeaturesModal.tsx:250`）、プレビューパネルへは渡していない（`:261-271`）。
- 文字組みスタジオも `src/components/mojikumi/useMojikumiStudioState.ts:388` で `scaleFactor: isPixelProject ? 1.0 : 1.35` と固定値を使う。ホストの `MojikumiStudioModal` 呼び出し箇所（`AppModalsHost.tsx:715-728`）には `exportScaleFactor` が渡されておらず、`src/components/mojikumi/types.ts` の props 型にも存在しない。`raw` プリセット（1.0）やカスタム倍率を選んでも組版プレビューは常に 1.35 倍でコンパイルされる。
- 固定値の内訳：降下量基準 1030 は `src/utils/quality/checker.ts:140-141` の `px(v) = round(v * upm/1000)` 経由で UPM 比例化済み（`:348`）。グリッド整列のステム幅範囲は 71579e1 で `0.015 * UPM 〜 0.25 * UPM` に変更済み（`gridFittingEngine.ts:86-87`、UPM 1000 では 15〜250）。一方、複雑度分母 1600 は `src/utils/projectDiagnostics.ts:267` で UPM を受け取らず固定のまま。グリフ比較のオフセット範囲 ±250 は `GlyphCompareModal.tsx:450-451,463-464` で固定。フッターの文言「赤破線はベースライン (Y=800)」は `QualityModalFooter.tsx:27` に残る（ガイド線自体は UPM 連動）。短冊ビューの行間係数 1.8 は `PoetryTanzakuView.tsx:38-42` で意図的維持のコメント付きで残る（共通定数 `MOJIKUMI_Q_TO_PX = 1.35` と不一致）。

### P1 輪郭移動後の `lsb` / `advanceWidth` ズレと `palt` 未同期 — 部分的

`lsb` の再計算は各ツールに散在するが、共通の後処理と `palt` への通知はない。

- 再計算がある箇所：濁点合成（`dakutenHelper.ts:621-622`、`useGlyphSynthesisState.ts:451`、bbox から `lsb` を再計算）、サイズ統一（`transform.ts:1187-1194` の `normalizeGlyph` が `lsb` と `advanceWidth` を返し、`BatchNormalizeModal.tsx:393-395,414-416` で書き戻す）、ウェイト補間（`WeightInterpolationModal.tsx:468-475` で `lsb` を bbox 左端から再計算、`adjustAdvanceWidth` オプションあり）、グリッド整列（`gridFittingEngine.ts` で `lsb: computeLsbFromContours(...)` を返す、71579e1 で導入）、サイドベアリング一括調整（`metricsHelper.ts:238-` で `lsb` と `advanceWidth` を再計算し、変更明細 `changedDetails` を返す）。
- ないもの：幅変更時の「要再計算バッジ」や `palt` / `vpal` の要更新フラグは存在しない（`要再計算`・`要palt`・`stalePalt` の grep は0件）。`onMetricsChanged?.('palt')` の呼び出しは濁点合成（`useGlyphSynthesisState.ts:664,775`）、サイズ統一（`BatchNormalizeModal.tsx:435`）、ウェイト補間（`WeightInterpolationModal.tsx:531`）にあるが、`App.tsx`・`AppModalsHost.tsx` に受け手が存在せず、現行ではデッドコールである。

## 機能別判定

### 1. 濁点・小書き合成

#### 問題1：ライブSVGプレビューの対象漏れ — 部分的

- プレビュー・一括実行とも、基底文字の輪郭解決に `resolveSourceContours` を使っている（プレビュー：`useGlyphSynthesisState.ts:425-434`（基底）、`:441-451`（単独濁点・半濁点 U+309B/U+309C も同関数で解決）。一括実行：`dakutenHelper.ts:600-640`（親文字）、`:565-590`（単独濁点・半濁点も解決し、あれば手続き生成より優先））。
- 対象件数もピクセル対応で、`availableDakutenSources` の判定は `isGlyphCompleted`（`useGlyphSynthesisState.ts:229-248`）、`dakutenTargetCount` も同じ基準（`:543-558`）。
- 残っているのは「上書き警告カウント」の表示がない点である。`DakutenSynthesisPanel.tsx` にあるのは「作成済: X / Y字」バッジとフッターの対象件数のみで、上書き対象・ロック対象の件数表示はない。既存・ロック件数は0件時のトースト文言（`useGlyphSynthesisState.ts:606-625,717-736`）にだけ出る。

#### 問題2：`advanceWidth` 過小算出による右端はみ出し — 解決済み

- 旧式（`maxX - lsb`）は存在しない。現行式は一括実行・プレビューで同一で、一括は `dakutenHelper.ts:623-631`（`baseAdvance = sourceGlyph.advanceWidth || existing?.advanceWidth || upm`、`rightMargin = max(0, min(lsb, round(upm*0.05)))`、`advanceWidth = max(baseAdvance, round(combinedBbox.maxX + rightMargin))`）、プレビューは `useGlyphSynthesisState.ts:452-457`。
- `lsb` は合成後 bbox から再計算する（`dakutenHelper.ts:621-622`、`useGlyphSynthesisState.ts:451`、ともに `max(0, round(combinedBbox.minX))`）。
- UPM 超過の警告もある。`overflowsUpm`（4辺と UPM の比較）をプレビューで算出し（`useGlyphSynthesisState.ts:459-463`）、`DakutenSynthesisPanel.tsx` で「UPM境界超過」バッジと送り幅ガイド線（拡張時は琥珀色）を表示し、送り幅の数値表示（「送り幅: XU（元YUから自動拡張）」）もある。
- 留保点：右余白は `lsb` そのものではなく `min(lsb, 5% UPM)` に上限があり、計画の「`combinedBbox.maxX + 右余白確保`」の字義どおりの対称マージンではない。`lsb` は0でクランプされるため、輪郭が原点より左にはみ出す場合の負の `minX` は `lsb` に反映されない。濁点アクセント自体は `clampToEmBox`（`dakutenHelper.ts:409-429`）で EM ボックス内に収められるため、超過が起きうるのは主に基底文字自体が UPM を超えている場合である。小書き合成は別経路で、`kanaHelper.ts:87-88` は `advanceWidth` を親文字の値のまま維持し、`lsb` のみ再計算する。

#### 問題3：一括Undo未接続と設定リセット — 未解決

- `GlyphSynthesisModalProps`（`src/components/glyphSynthesis/types.ts:37-56`）に `commitAtomicBatch` の項目自体がない。`commitBatchHistory` は型としてはあるが、実際の呼び出し元 `AppModalsHost.tsx` の `'synthesis'` ケース（`:477-490`）は `commitHistory` と `commitProjectHistory` しか渡しておらず、`commitBatchHistory` を渡していない。
- そのため実行時はフォールバック分岐に入る。`useGlyphSynthesisState.ts:639-645`（濁点）および `:750-756`（小書き）で、`commitBatchHistory` がなければ `changedUnicodes` を `commitHistory(u)` で1文字ずつループする。
- 設定の保持も未接続である。`useGlyphSynthesisState.ts` は `persistedState` / `onPersistedStateChange` を受け、初期値に使い（`:93-151`）、変更を `useEffect` で親へ同期する（`:159-188`）配管が 71579e1 で追加されたが、ホストの `'synthesis'` ケースはどちらも渡していないため `hasPersistence` は常に false で、開くたびに全調整値が初期値へ戻る。ホストはモーダル切替時にアンマウントする設計である（`AppModalsHost.tsx:247-248` のコメント）。`GlyphSynthesisModal.tsx:51` の `if (!isOpen) return null` も同じ方向に働く。

### 2. サイズ・太さ統一

#### 問題1：細幅文字・小文字の過度な強制拡大 — 部分的

- `fitBox` は均一スケール（`src/utils/path/transform.ts:1098-1107`、`scale = min(targetW/bbox.width, targetH/bbox.height)`、縦横同率）で、最大辺が枠に合うまで拡大する。保護が OFF なら計画の指摘どおりの挙動が残る。
- 保護は存在する。`protectSmallKanaOrNarrow`（既定 true、`BatchNormalizeModal.tsx:108-110`）が ON の場合、保護対象なら `scale = min(scale, 1.0)`（拡大禁止・縮小のみ、`transform.ts:1090-1105`）。保護対象は `transform.ts:1020-1043` の2集合で、小書き仮名（ぁぃぅぇぉっゃゅょ等 24コード＋ U+31F0–31FF）と狭い約物（`・` U+30FB、`「」` U+300C–300F、`、。` 等）である。さらに `unicode` 未指定かつ bbox が目標の 35% 未満の場合も保護対象になる（`:1093-1096`）。
- 保護対象外で、計画の例に挙がった文字がそのまま拡大される。`い`（U+3044）、`l`（U+006C）、`1`（U+0031）はどちらの集合にも含まれないため、保護 ON でも枠いっぱいに引き伸ばされる。
- 「プロポーショナル保護モード」（高さ基準維持・極端な小文字除外オプション）は存在しない。§2 関連ファイルに `proportional` / `プロポーショナル` の記述はなく、モードは `fitBox` / `scalePercentage` / `centerOnly` のみ（`transform.ts:1050`）。
- 最小ボックス下限は緩和済みである。`src/components/batch/BatchOptionsSection.tsx:100` で `minBoxSize = max(50, round(UPM * 0.1))`（UPM 1000 なら 100）で、スライダーの `min` に使われる（`:211,228`）。計画の指摘した `0.5 * UPM` の下限は `BatchNormalizeModal.tsx`・`transform.ts`・同ファイルのいずれにも存在しない。ただし下限は UI スライダー側の制約で、`normalizeGlyph` 自体には最小ターゲット値の強制はない。

#### 問題2：ピクセル文字・ロック文字の扱い不備 — 部分的

- 対象収集はピクセル対応である。`BatchNormalizeModal.tsx:213-245` で `resolveGlyphContoursForTools` を使い、解決済み輪郭が空のものだけ除外する。`includePixelGlyphs` トグル（既定 true、同 `:113-115`）で除外も選べる。ピクセル件数は表示され、`pixelGlyphCount` を対象収集中に数え（`:219-221`、IVS も `:230-232`）、`BatchOptionsSection.tsx:148-163` で「ピクセル文字もベクター変換して対象に含める（N字）」と表示する。プレビューにも「ドット→ベクター変換」バッジがある（`BatchPreviewSection.tsx:111-115`）。
- ロック保護は実装済みで件数表示もある。適用対象は `unlockedTargetGlyphs` / `unlockedTargetIvs` に絞られ（`BatchNormalizeModal.tsx:248-257`）、`setProject` 内でも再チェックする（`:391,408`）。フッター左情報に「選択中: N文字（ロック中 M文字除外）」（`:500-505`）、主ボタンに「ロック除く N 文字に一括適用」、完了トーストにも「ロック中のM文字をスキップ」（`:442-450`）。
- `lsb` / `advanceWidth` の再計算もある。`normalizeGlyph` が `lsb = max(0, round(finalBbox.minX))` と `advanceWidth`（統一時）を返し（`transform.ts:1187-1194`）、適用時に書き戻す（`BatchNormalizeModal.tsx:393-395,414-416`）。
- 残っている点は2つある。1つは共通基盤で述べた呼び出し方の誤りで、`resolveGlyphContoursForTools(g, project)` とプロジェクト全体を渡しているため、UPM が 1000 でないプロジェクトではピクセル解像が既定値で計算される。もう1つは、ピクセルグリフは既定でベクター変換され、適用時に `pixelData` と `vectorContoursBackup` が削除される（`BatchNormalizeModal.tsx:397,418`）点で、計画の推奨既定（プレビュー表示＋スキップ通知）とは異なり、破壊的変換が既定 ON である。ただしオプション欄に「元のドットデータ編集は解除されます」と注記はある（`BatchOptionsSection.tsx:153-155`）。

#### 問題3：プレビューの情報不足と設定非保持 — 部分的

- プレビュー情報はほぼ解決している。`BatchPreviewSection.tsx` に、変換前・変換後の実寸 W×H と X/Y 倍率（`:285-301`）、`LSB: 前 → 後`・`送り幅: 前 → 後` の数値表示（`:303-308`）、送り幅ガイド線（琥珀色破線）・ベースライン（赤破線）・目標枠（緑破線）・EM ボックス・中心十字線（`:208-242`）、保護対象バッジ「拡大保護対象」（`:117-121`）がある。欠けているのは `lsb` 位置のガイド線のみである（数値はあるが線はない）。
- 設定非保持は未解決で、§1問題3と同じ構造である。`BatchNormalizeModal.tsx` は `persistedState` / `onPersistedStateChange` の配管を持つ（`useState` 初期値 `:84-115`、同期 `useEffect` `:126-146`）が、ホストの `'batchNormalize'` ケース（`AppModalsHost.tsx:445-457`）はどちらも渡さず、`onMetricsChanged` も渡していない。ホストの切替時アンマウントと `BatchNormalizeModal.tsx:318` の `if (!isOpen) return null` により、再オープン時は既定値（`standard` プリセット等）に戻る。

### 3. ウェイト補間

#### 問題1：UIフリーズと禁止ダイアログ使用 — 解決済み

- `WeightInterpolationModal.tsx:683` の `handleBatchExportWeightFamilyZip` は `async` 関数で、ループ内で各ウェイトのコンパイル前に `await new Promise(resolve => setTimeout(resolve, 0))`（`:710`）で UI スレッドへ制御を返却する。71579e1 以前はこの yield がなかった（`git show 71579e1^` で確認）。
- プログレスバーと中止ボタンがある。`zipProgress` state（`:162-163`）、進捗表示（`{current}/{total}` と % バー）と「中断」ボタン（`:928-955`）、`abortZipRef`（`:174`）、各ウェイト前後の中断チェック（`:703-712,808`）、モーダルを閉じると中断フラグが立つ（`:209`）。
- `confirm` はファイル内に1件もない。71579e1 で旧版の `window.confirm`（旧:567、新規ウェイトプロジェクト作成時の確認）がインライン確認カード（`:895-923`「作成しない／確定して新規作成」）に置換された。
- 留保点：`compileFont` 自体は同期関数（`compilerCore.ts:257`）のため、yield はウェイト間のみで、1ウェイトのコンパイル中は依然ブロックする。進捗はコンパイル前に `current: i+1` を表示する（`:708`）ため、表示が1段階先行する。ZIP 出力自体に上書き確認はない（ダウンロードが直接走る）。

#### 問題2：一括Undoの分断とメトリクス非連動 — 未解決

- 一括Undoは未解決である。基盤は存在するが、実行経路に接続されていない。`WeightInterpolationModal.tsx:442-464` の `handleApplyToProject` は `onCommitAtomicBatch` があれば `includeProject: scope === 'all'`、`label: 'weight-batch'` で呼ぶ分岐を持つが、`App.tsx:1027` が渡す `commitAtomicBatch` はホストの props 型（`AppModalsHost.tsx:94-`）にも分割代入にも存在せず（grep 0件）、`weightInterp` ケース（`:510-527`）も `onCommitAtomicBatch` を渡していない。したがって実行時は常にフォールバックが走る。フォールバックは `commitBatchHistory`（グリフごとに別連番）と別途 `commitProjectHistory`（プロジェクト設定履歴、別スタック・別連番）で、50文字適用後の Undo は1文字しか戻らず、設定とも同時には戻らない。
- メトリクス連動は部分的である。送り幅は `adjustAdvanceWidth` チェックボックスがあり（`:166`、既定 `false`、UI `:1447`）、ON 時のみ `advanceWidth + scaledWeightDelta * 2`（`:471-472`、ZIP 出力時も `:733,763`）。`lsb` は常に bbox 左端から再計算される（`:468-475` ほか）。カーニング値への補正・通知はない。`palt` については `onMetricsChanged?.('palt')` の呼び出しだけがあり（`:531`）、この prop はホストから渡されず、`App.tsx`・`AppModalsHost.tsx` 内に受け手は存在しないため事実上のデッドコードで、バッジや通知 UI はない。

#### 問題3：マスター補間タブの検索不足とサイレント失敗 — 部分的

- トポロジー不一致の警告は、選択中のペアについては解決済みである。`masterCompatStatus`（`WeightInterpolationModal.tsx:377-418`）が輪郭数不一致・開閉輪郭混在・同一文字・空輪郭を判定し、`ModalAlert` で表示する（`:1569-`）。輪郭数不一致時の文言は「注意: 輪郭数が異なります（A: n / B: m）— 50%で切り替わります」。フォールバック自体は `interpolateContours`（`straightAndExpand.ts:168-174`）で、輪郭数が異なれば近い方のマスターの複製を返す（t<0.5 なら A、そうでなければ B）。頂点数不一致の場合はリサンプリング補間（同:200-）で、フォールバックではない。留保点として、警告は選択中の1ペアのみで、「補間不可・フォールバック対象」の件数警告やバッジ一覧はない。プレビューもフォールバック結果をそのまま描き、「フォールバック」である旨の区別表示はない。
- グリフ選択の検索はあり、サムネイルはない。`masterSearchQuery`（`:173`、入力欄 `:1501`、フィルタ `:1511-1516`）で文字・16進コードによる絞り込みができる（71579e1 で追加）。マスター A/B の選択は `<select>` のテキスト選択肢（文字＋輪郭数）のみ（`:1526-1553`) で、SVG サムネイルはない。
- ピクセルプロジェクトの ZIP 出力は部分的である。`zipMergeOverlaps` / `zipBalanceSideBearings` はピクセルプロジェクトでは既定 OFF（`:164-165`、モーダル開示時 `:213-214`）で、チェックボックスで手動切替が可能（`:1458-1472`）で、`compileFont` へ渡される（`:792-793`）。ドキュメントのいう「強制無効化」ではなくなったが、既定 OFF のままで、ピクセルグリフへの影響の説明・警告表示はない。
- ピクセルグリフの扱いも部分的である。対象収集・プレビュー・適用のすべてで `resolveGlyphContoursForTools` を使う（`:181-184`）ため、ピクセル専用グリフは対象に含まれ、空白扱いされない。ただし呼び出しが `resolveGlyphContoursForTools(g, project)` で、プロジェクト全体を `metadata` 引数に渡しているため、UPM・ascender・descender が読めず既定値（UPM 1000、ascender 0.8×UPM、descender -0.2×UPM）に落ちる。`pixelFontSettings` も渡されない。適用時に `pixelData` を無言で破棄する（`:468,495,611,642,732,762`）。トーストにピクセル変換の言及はなく、事前選択（変換／スキップ）もない。
- ロック保護は解決済みである。対象集計で `locked` を分離し件数化し（`:261-305`）、適用時にスキップし（`:465,492,596,627`）、マスター適用でも拒否する（`:844`）。件数をトーストとスコープバッジに表示する（`:424-425,534,541,1409`）。

### 4. カーニング調整

#### 問題1：描画対象とSVGプレビューの不整合 — 部分的

- 共有ヘルパーは存在する（`glyphCompletion.ts:41-107`、`isGlyphCompleted` はピクセルも完了扱い）。しかし `KerningModal.tsx` 内で `resolveGlyphContoursForTools` / `resolveSourceContours` の呼び出しは0件である。
- ペア比較 SVG は `glyph.contours` を直接読む（`:1124,1140,1166,1181`）ため、ピクセル専用グリフはパスが空になり空白表示になる。ただし `hasDrawableGlyph`（`:99-107`）は `pixelData` を含むため、ピクセルペアも選択・スライダー調整は可能で、見た目だけ空白という不一致が残る。組版サンプルも `glyph.contours` のみ（`:1223-1249`）で、輪郭がない文字は破線の空枠になる（`:1232-1245`）。
- 自動カーニング計算は計算層では対応している。`calculateAutoKernOffset`（`metricsHelper.ts:434-`）は内部で `resolveSourceContours` を使いピクセルを輪郭化する（`:455-468`）。ただし KM の呼び出しは `pixelOptions` を渡さない（`KerningModal.tsx:619`）ため ascender/descender・ピクセル設定は既定値になる。
- サイドベアリング一括調整も計算層では対応している。`batchAdjustSidebearings`（`metricsHelper.ts:238-`）はベクターがなければ `resolveSourceContours` で解決し（`:267-278`）、`isGlyphCompleted`（`:258`）でピクセル専用グリフをスキップしない。水平シフト時は輪郭を実体化して `pixelData` をクリアする（`:373-389`）。KM の呼び出しは `pixelOptions` を渡さない（`:668-680`）。
- サイドベアリングプレビューは表示層で未対応である。`sbPreviewGlyph.contours` のみを使い（`:1506,1529`）、ピクセル専用グリフでは「まだ作図されていません」と表示される（`:1531-1535`）。

#### 問題2：SVG表示範囲のクリップ — 未解決

- viewBox は固定幅である。ペア比較 SVG は2行とも `viewBox={`0 0 ${upm * 2} ${upm}`}`（`:1118,1160`）で、合算 bbox に応じた動的算出はない。親コンテナは `overflow-hidden`（`:1107,1116,1158`）で、送り幅が大きい文字や EM 枠をはみ出す字形は枠端で切断される。組版サンプルは幅だけ動的（`sampleLayout.totalWidth`、`:1223`）で高さは `upm` 固定である。
- ガイド線はない。ペア比較 SVG・組版サンプル SVG に `<line>` は存在しない。ベースラインも送り幅境界も描かれていない。ガイド線があるのはサイドベアリングタブのプレビューのみで、LSB（緑破線）と送り幅境界（赤破線）（`:1512-1530`）である。ここにもベースライン線はない。
- 右グリフのドラッグ調整はない。KM 内の `onPointer` / `onMouse` / ドラッグ処理は存在しない。調整手段はスライダーと数値入力のみである。

#### 問題3：操作性とツール連携不足 — 未解決

- 差分サマリーはない。`batchAdjustSidebearings` はグリフごとの `changedDetails`（`prevLsb` / `newLsb` / `prevAdvance` / `newAdvance`）を返す（`metricsHelper.ts:229-237`、格納 `:390-397`）。しかし KM は `{ updatedGlyphs, modifiedCount, lockedSkippedCount }` だけを受け取り（`:668`）、`changedDetails` への言及は KM 内に0件である。UI に出るのは件数のみのトースト（`:717-718`）である。
- GPOS 設定への直接リンクはない。`KerningModalProps`（`:38-56`）に遷移用 prop はなく、ホストの `kerning` ケース（`AppModalsHost.tsx:493-506`）も遷移ハンドラを渡さない。フッターは登録ペア数と「閉じる」のみ（`:759-773`）である。なおデータ面の同期はあり、ペア編集時に `customKerningPairs` の金額を同期・無効化する（`kerningPairs.ts` の `syncCustomKerningPairAmounts` / `disableCustomKerningPairs` を `KerningModal.tsx:406,453,489,541,640,923` で使用）。これは連携ではなく値の一致維持である。
- ロック保護は解決済みである。`batchAdjustSidebearings` が `locked` を数えてスキップし（`metricsHelper.ts:275-278`）、KM が件数を表示する（`:668,682-684,717-718`）。テストも「ロック保護 1件除外」を assert している（`kerningModal.test.tsx:379-384`）。ペアカーニングの値編集はグリフ本体を変更しないためロック対象外である。

### 5. 品質チェック（診断・修復・最適化）

#### 問題1：ロック保護無視と非安全Undo — 未解決

- ロック保護はない。`locked` への言及は `src/utils/quality/`・`src/utils/qualityChecker.ts`・`src/utils/projectDiagnostics.ts`・`src/components/quality/`・`src/components/ProjectDiagnosticsPanel.tsx` 全体で0件である。`src/types/glyph.ts:23` に `locked?: boolean` は存在する。以下すべてにロック判定・スキップ件数表示がない。`fixQualityIssue`（`src/utils/quality/fixers.ts:22`、冒頭ガードは輪郭有無のみ）、`batchFixQualityIssues`（同ファイル、委譲のみ）、`batchOptimizeProjectNodes`（`nodeOptimizer.ts:52`）、`batchEqualizeProjectStrokes`（`strokeEqualizer.ts:39`）、`batchOptimizeProjectExtrema`（`extremaOptimizer.ts:37`）。
- 一括Undoは原子化の基盤はあるが、品質経路には未接続である。`commitAtomicBatch` は `useUndoRedo.ts:865` に存在するが、非テストコードでの呼び出し箇所は0件である。`App.tsx:171,1027` は `AppModalsHost` に渡しているが、ホストの props（`:106-108`）・分割代入に宣言がなく、`case 'quality'`（`:457-`）は `FontQualityModal` に `commitHistory` のみ渡すため、prop は破棄される。品質モーダルは `commitHistory` のみ受け取る（`src/components/quality/FontQualityModal.tsx:27,38`、同 `:377,433` で転送）。一括修復・一括最適化・均一化・極値追加はすべて `commitChangedGlyphHistory`（`src/utils/historyHelper.ts:31-43`）経由でグリフごとに `commitHistory(unicode)` を呼ぶため、Undo は1文字ずつしか戻らない。単発修正 `handleFixIssue`（`useQualityActions.ts:173` の `commitHistory(issue.unicode)`）だけは対象指定が正しい。
- 診断からの空グリフ追加は引数なし呼び出しのままである。`ProjectDiagnosticsPanel.tsx:73` で prop 型が `commitHistory?: () => void`（Unicode を取れない）で、`handleAddGlyph`（`:183`）と `handleBatchAddFilteredEmpty`（`:248`）がどちらも `commitHistory()` を引数なしで呼ぶ。`commitHistory` は引数省略時に `targetUnicode ?? selectedUnicode`（`useUndoRedo.ts:613` 付近）で選択中グリフをスナップショットするため、追加した文字ではなく選択中の別グリフの履歴が記録される。一括追加では N 文字分の追加に対し履歴登録は1回だけである。Undo しても追加グリフは消えず、選択中グリフが復元される形になる（コード上の帰結）。

#### 問題2：ピクセル文字の診断・修復・表示ズレ — 部分的

- 診断は解決している。`src/utils/quality/checker.ts:89-110` の `resolveGlyphContours` がピクセル専用グリフを `pixelGridToContours` で輪郭化し、重複チェック（`:158`）・各グリフ検査（`:226`）で使う。`src/utils/projectDiagnostics.ts:24-60` も同等の resolver を持ち、ピクセル専用は作成済み扱いになる。共通ヘルパー `resolveSourceContours` / `resolveGlyphContoursForTools`（`glyphCompletion.ts`）も存在するが、チェッカーと診断はそれぞれ独自のローカル版を使っており、統一はされていない。
- 修復は未解決である。`fixers.ts:22` で `!glyph.contours || contours.length === 0` なら `success: false` を返すため、ピクセル専用グリフは自動修復不能である（`batchFixQualityIssues` も同関数に委譲）。3つの一括最適化も `contours.length === 0` で `continue` / `return` し（`nodeOptimizer.ts:52`、`strokeEqualizer.ts:39`、`extremaOptimizer.ts:37`）、ピクセル専用は処理件数にも数えられず無言スキップされる。
- 表示は未解決である。`ProjectDiagnosticsPanel.tsx:275-310` の `renderGlyphThumbnail` は `glyph.contours.length > 0` のときだけ `GlyphPreviewSvg` を出し、それ以外はシステムフォントの文字と「未作成」／「下書き」ラベルになる。診断上は完成扱いのピクセル専用グリフでもサムネイルは未作成表示になる。`QualityIssueCard.tsx:37-38` も `glyphData?.contours || []` のみ参照し、ピクセル専用は SVG が空になる。作成グリッド側 `GlyphGridCard.tsx:240-310` も輪郭がある場合だけ自作 SVG を描き、ピクセル専用はシステムフォント表示になる（ただしラベル `:166` は「作成済 (ドット)」と正しい）。

#### 問題3：非同期バッチの競合状態と固定UPM — 部分的

- 非同期バッチは、スキャンは対策済みで、一括最適化は未対策である。スキャン／診断は `useQualityActions.ts:77-82,130-160` に `mountedRef`・`isOpenRef`・世代カウンタがあり、モーダルを閉じると世代を進めて待機中タイマーを破棄する。一方、ノード最適化（`:208`）・ストローク均一化（`:300`）・極値最適化（`:393`）はいずれも `setTimeout(..., 50)` を ref に保持しない素の呼び出しで、キャンセルフラグ・Abort・最新ステート参照（`projectRef` は当ファイルに存在しない）・中断 UI がない。パネルは実行中表示とボタン無効化のみ（`NodeOptimizerPanel.tsx:233-250`、進捗率なし）である。モーダルを閉じてから 50ms 以内にタイムアウトが発火すると、クリック時点の `project` クロージャで計算した `updatedProject` が `setProject` され、その間の最新編集を上書きしうる。緩和要素として `isOptimizing` ガードで連続実行は防がれ、処理本体は同期ループのため 50ms の猶予窓以外の中断余地はない。
- 固定値の内訳：降下量 1030 は解決済み（判定式として）。`checker.ts:140-141` で `px(v) = round(v * upm/1000)` を定義し、`:348` は `bbox.maxY > px(1030)` である。他の閾値（680／780／840／920 等）も `px()` 経由である。`fixers.ts:48` 以降のベースライン整列も UPM の 3%／96%／97%と `resolveBaselineY` で比例化されている。UPM 2000 のテストも `checker.test.ts`・`fixers.test.ts` にある。複雑度分母 1600 は未解決で、`projectDiagnostics.ts:267` の `analyzeGlyphComplexity` は `sizeScore = min(20, round(((bboxWidth+bboxHeight)/1600)*20))` で UPM を受け取らず、UPM 2048 ではサイズ寄与が半減する。フッターガイド Y=800 は部分的で、ガイド線自体は UPM 連動（`QualityIssueCard.tsx:68,70` で `resolvedMetrics.baselineY`＝ascender または 0.8×UPM、`font/constants.ts` の `resolveBaselineY`）だが、`checker.ts:19` の `DEFAULT_BASELINE_Y = 800` は他からの使用が見つからず、残っている固定表記は `QualityModalFooter.tsx:27` の文言「赤破線はベースライン (Y=800)」のみである。
- 重複シェイプからグリフ比較への導線はない。`checker.ts` は `details.duplicateWithUnicode/Char` を付けるが、`src/components/quality/`・`ProjectDiagnosticsPanel.tsx` 内に `glyphCompare`／「グリフ比較」への言及は0件である。`QualityIssueCard.tsx:310-400` のボタンは自動修正・ヒートマップ診断（過剰ノードのみ）・キャンバスで開くのみで、`handleGoToGlyph` はエディタ選択とモーダルを閉じるだけである。

### 6. グリフ比較

#### 問題1：キャンセルボタンの破綻 — 未解決

- モーダル内の全変更は即時反映である。`src/components/GlyphCompareModal.tsx` の文字選択・スライダー・トグルはすべて `onChangeOverlaySettings`（＝親の `setOverlaySettings`）を直接呼ぶ（例：`handleSelectRefChar`（`:151-158`）、不透明度・オフセットの `SliderRow` onChange（`:432-468`））。
- 親側は App レベルの `useState` で、変更のたびに localStorage へ永続化される（`src/App.tsx:474-497`）。モーダルへは `overlaySettings={overlaySettings} onChangeOverlaySettings={setOverlaySettings}` が渡される（`AppModalsHost.tsx:532-543`）。
- スナップショット／ロールバックのコードは存在しない（モーダル内の `snapshot` / `rollback` / `initial` の grep は0件）。フッターは完了もキャンセルも同一動作で、`ModalFooter onPrimary={onClose} onCancel={onClose}`（`:507-508`）である。Esc キーも `onClose()` を呼ぶ（`:110-117`）。したがってキャンセルしても変更は確定したまま残る。

#### 問題2：拡大縮小（Scale）UIの完全欠落 — 未解決

- モーダル側の `SliderRow` は不透明度（`:432`）、横オフセット X（`:447`）、縦オフセット Y（`:460`）の3本のみである。scale のスライダー・数値入力は存在しない。モーダル内の `scale` への言及は `handleResetTransform` での `scale: 1.0`（`:165`）のみである。
- 一方、型には scale が存在する（`src/types/canvas.ts:65-78`、`GlyphOverlaySettings.scale: number`）。キャンバス側は描画している（`GlyphComparisonLayer.tsx:67` の `const scale = overlaySettings.scale ?? 1`、`:72` の transform に `scale(${scale})` を含む）。リセット処理も scale を初期化する。つまり「キャンバス側は対応済み・モーダル側に UI なし」というドキュメントの指摘どおりで、初期値は `scale: 1.0`（`src/App.tsx:486`）のままモーダルから変更する手段がない。

#### 問題3：プレビュー欠如・固定オフセット範囲・ピクセル漏れ — 部分的

- ライブ重ね合わせ SVG プレビューは未解決である。モーダル内に `svg` / `Preview` の記述は0件で、2文字の重ね合わせ確認はキャンバス上でしかできない。
- オフセット範囲 ±250 固定は未解決である。X・Y とも `min={-250} max={250}`（`GlyphCompareModal.tsx:450-451`、`:463-464`）で、モーダル内に `unitsPerEm` / `UPM` の参照はなく、提案の `±0.5 * UPM` への動的化は未実装である。
- ピクセル専用グリフは、レイヤー側は解決済みで、モーダル側は未解決である。71579e1 で `GlyphComparisonLayer.tsx` が `resolveGlyphContoursForTools` を使うよう変更され（現行コード `:44-51`）、ピクセル専用グリフも `pixelGridToContours` 経由で描画輪郭に解決される（`glyphCompletion.ts:100-140`）。71579e1 以前は `refGlyph.contours` のみを見ていた（同コミットの差分で確認）。一方、モーダルの比較対象一覧はベクター輪郭のみで抽出する（`GlyphCompareModal.tsx:127-130`、`.filter((g) => g && g.contours && g.contours.length > 0)`）。推奨ペアの作成済み判定も輪郭のみ（`:298`、`project.glyphs[...]``?.contours?.length > 0`）。ピクセル専用グリフは一覧に現れず、参照文字として選択できないため、レイヤーが描画できてもモーダルからは使えない。

### 7. 縦書き・合字（OpenTypeフィーチャー）

#### 問題1：出力スケールの乖離 — 未解決

- プレビュー用コンパイルは固定値のままである。`src/components/openTypeFeatures/OpenTypePreviewPanel.tsx:64-69` で `compileFont(cleaned, { scaleFactor: isPixel ? 1.0 : 1.35, ... })` としている。`OpenTypePreviewPanelProps`（`:9-16`）に `exportScaleFactor` の受け口はない。
- プロジェクト設定からの算出処理自体は存在する。`AppModalsHost.tsx:238-244` で `exportScaleFactor`（ピクセル=1.0、`standard_jp`=1.35、`raw`=1.0、それ以外はカスタム値）を算出し、`:679` で `OpenTypeFeaturesModal` へ渡している。しかし `src/components/OpenTypeFeaturesModal.tsx` は `exportScaleFactor` を受け取り（`:33`）、`PaltMetricsPanel` へだけ渡し（`:250`）、プレビューパネルへは渡していない（`:261-271`、プレビューへの props に `exportScaleFactor` なし）。
- 対照的に palt 側は `exportScaleFactor` を表示値のスケールに使っており（`PaltMetricsPanel.tsx:50-53`、`:164-166`）、同じモーダル内でプレビューだけが乖離している。`compilerCore.ts:360-365` は `options.scaleFactor` がなければ 1.35 にフォールバックするため、書き出しプリセットが `raw`（1.0）やカスタム値の場合、プレビューと実出力の見え方はズレたままである。

#### 問題2：空プレースホルダーの誤認 — 未解決

- 作成済み判定はすべて「キー登録の有無」のみである。共通の `isGlyphCompleted`（`glyphCompletion.ts:34-39`、輪郭または塗りつぶしピクセルがある場合に true）は §7 のファイル群（`useOpenTypeFeaturesState.ts`、`VertFeaturesPanel.tsx`、`LigaturesPanel.tsx`、`OpenTypeFeaturesModal.tsx`）から一度も参照されていない（grep 0件）。
- 判定の実体は `src/components/openTypeFeatures/useOpenTypeFeaturesState.ts:93-96` で `existingUnicodes = new Set(Object.keys(project.glyphs || {}).map(Number))` である。これが縦書きパネル・合字パネルへ渡される。縦書き自動検出も同じキー判定で、同ファイル `:189-200`（`handleAutoDetectVerticalGlyphs`）で `existingUnicodes.has(sub.vertUnicode) || existingUnicodes.has(sub.sourceUnicode)` なら有効化する。白紙グリフ（キーだけ存在）も検出・有効化される。
- 表示バッジもキー判定のみである。`VertFeaturesPanel.tsx:178-179`（`hasSource` / `hasTarget` は `.has()` のみ）、`LigaturesPanel.tsx:132-139`（`hasTarget` / `hasAllInputs` は `.has()` のみ）。白紙グリフが「専用字形」「合字作成済み」相当として扱われる。

#### 問題3：GPOSタブの未配線と合字作成の不便さ — 部分的

- GPOS カーニングタブは部分的である。登録ペア数の要約はある（`src/components/openTypeFeatures/GposKerningPanel.tsx`、件数表示。件数は `OpenTypeFeaturesModal.tsx:82-86` で `countDistinctKerningPairs` により算出し、タブバッジにも表示）。しかしパネル本体は静的テキストのみで、カーニング調整モーダルへの遷移ボタンはなく、代表ペア一覧もない。テキストで「ツールバーの『カーニング調整』モーダルからシームレスに行えます」と書かれているだけである。
- カスタム合字フォームは部分的である。空き PUA コードの自動提案はない（フォームは名称・種別・トリガー文字・ターゲット Unicode の自由入力のみ、`LigaturesPanel.tsx:69-128`。`handleAddCustomLigature`（`useOpenTypeFeaturesState.ts:220-263`）は入力検証とパースのみで、PUA 空き検索・提案ロジックなし）。ターゲット存在警告は、フォーム追加時にはない（`handleAddCustomLigature` は `existingUnicodes` を参照しない）。ただし登録後の一覧では「合字未作成」バッジ（`LigaturesPanel.tsx:177-184`）と「入力字不足」バッジ（`:185-192`）が表示される。つまり事後表示はあり、事前警告・自動提案はない。
- 縦書きメトリクス履歴登録タイミングは概ね解決している（ただし数値入力自体が存在しない）。縦書きメトリクス入力は数値テキスト入力ではなく range スライダー2本のみ（`VertFeaturesPanel.tsx` の `defaultVertAdvance` / `vertOriginY` スライダー）である。履歴は `onPointerDown` と `onFocus` でセッション開始時に1回コミットする（同パネル、両スライダーに `onPointerDown={onCommitHistory} onFocus={onCommitHistory}`）。`onChange` は `updateVerticalMetricField`（`useOpenTypeFeaturesState.ts:155-175`）で `setProject` のみ行い、変更ごとの履歴登録はしない。さらに `commitProjectHistory`（`useUndoRedo.ts:840-861`）は連続する同一スナップショットを無視するため、pointerdown＋focus の二重呼び出しでも履歴が二重化しない。キーボード連続変更もフォーカス時の1エントリに集約される設計になっている。残る注意点として、フォーカスを伴わずに値が変わる経路はないため実害は見当たらないが、画面での動作確認はしていない。
- 参考：759eb57 の §7 関連変更として、`VertFeaturesPanel.tsx` のスライダー範囲が UPM 連動になった（`minVertAdvance` / `maxVertAdvance` / `maxVertOriginY` を `safeUpm` から算出）。これはドキュメント §7 の問題リストにはない項目の改善で、上記3件の判定には影響しない。

### 8. 文字組み・組版（文字組みスタジオ）

#### 問題1：プレビューコンパイルの欠落・スケールズレ・標準確認ダイアログ — 未解決

- スケールは固定である。`src/components/mojikumi/useMojikumiStudioState.ts:388` で `scaleFactor: isPixelProject ? 1.0 : 1.35` と固定している。`exportScaleFactor` は `AppModalsHost.tsx:238-244` で算出され、`OpenTypeFeaturesModal` には渡されている（同:679）が、`MojikumiStudioModal` の呼び出し箇所（同:715-728）には渡されておらず、`src/components/mojikumi/types.ts` の props 型にも `exportScaleFactor` は存在しない。フックもスケール引数を受け取らない。`raw` プリセット（1.0）やカスタム倍率を選んでも組版プレビューは常に 1.35 倍でコンパイルされる。
- サブセット抽出の欠落がある。プレビュー用サブセットは `useMojikumiStudioState.ts:344-347` で `buildPreviewProject(project, deferredCustomText)` と本文テキストのみから作られ、`collectPreviewGlyphUnicodes`（`src/components/testpreview/hooks/useTestPreviewState.ts:151-181`）も入力テキストと縦書き派生・合字の派生字しか追加しない。一方、雑誌ビューの見出し・リード・タイトル・著者名は `AozoraWork` の別フィールド（`src/components/mojikumi/aozoraTexts.ts:3-17`）で、`MojikumiStudioModal.tsx:446-449` から `MagazineLayoutView` に渡される。例として `ginga` の見出し「銀河ステーション、銀河ステーション」やリード中の「卓子」「ピンセット」「活字」は本文テキストに含まれないため、サブセットから漏れてカスタムフォントでは表示されない（システムフォントにフォールバックする）。カスタムテキスト時は見出しが「カスタムテキスト」、リードが「編集中のカスタムテキストです。」に置き換わる（`useMojikumiStudioState.ts:230-239`）が、これらの文字も抽出対象外である。`wagahai` のように見出し・リードが本文と重なる作品では問題が表面化しない。
- `window.confirm` が残っている。`useMojikumiStudioState.ts:515-519` の `handleSelectWork` 内で、作品切替時に `window.confirm('編集中のカスタムテキストがあります…切り替えますか？')` を使用している。インライン確認 UI への置換はされていない。

#### 問題2：縦書き `vert` 機能の強制無効化とぶら下げ判定漏れ — 未解決

- `vert` / `vrt2` は5ビューすべてで強制 OFF で、トグルはない。`AkiryoCompareView.tsx:76,185`、`BookSpreadView.tsx:117,228`、`MagazineLayoutView.tsx:101,209`、`ManuscriptView.tsx:396,437`、`PoetryTanzakuView.tsx:127,233` のすべてで `fontFeatureSettings: '"vert" 0, "vrt2" 0'` を指定している。`"vert" 1` や vert 有効化トグルは mojikumi 配下に存在しない。代わりに `src/utils/mojikumiVertical.ts:117-184` の `getVerticalGlyphStyle` が CSS 回転（`ー`・括弧類の90度回転、句読点の右上配置など）で縦書きを模倣するため、ユーザーの縦書き専用グリフ（`vert` 置換字形）はプレビューで確認できない。
- ぶら下げ判定は部分的である。エンジン側は修正済みで、`src/utils/mojikumiEngine.ts:612-617` の `isBurasagariChar` は `BURASAGARI_CHARS`（句読点のみ、同:353）に加え `KINSOKU_CHARS.endBrackets` を含み、`simulateTypesetting`（同:1094-1117）では連続ぶら下がり（例：`。」`）も処理する。`ManuscriptView.tsx:66-68` はエンジンの `isHanging` をそのまま使う。ただし原稿用紙ビューの桁あふれ分岐（`ManuscriptView.tsx:148-157`、`row >= ROWS` の21字目）だけが `BURASAGARI_CHARS.has(unit.text)` を直接使っており、ここでは閉じ括弧はぶら下がらず新しい段に送られる。ドキュメントの指摘する「別判定」はこの分岐に残存する。
- 短冊の行間係数は未解決である。`PoetryTanzakuView.tsx:38-42` で `lineGapPx` は 1.8 係数を使用し、コメントで「共通Q→px定数と一致しない」ことを明示したうえで意図的に維持されている（`emPx` は `MOJIKUMI_Q_TO_PX = 1.35`、`mojikumiScale.ts:7`）。他のビューは 1.35 で統一されているため、共通定数との不一致という指摘内容自体は解消されていない。

#### 問題3：設定インポート・カスタムプリセット編集UIの欠落 — 部分的

- JSON 書き出しは解決済みである。`useMojikumiStudioState.ts:665-677` の `handleExportJson`（`currentConfig` をダウンロード）と `MojikumiStudioModal.tsx:143-146` の「JSON」ボタンがある。
- `'custom'` プリセットキーは解決済みである。`src/utils/mojikumiEngine.ts:196-206` に `custom: { name: 'カスタムアキ量', table: PRESET_BETA の深い複製 }` が定義済みである（同ファイルのコメントでベタ組み汚染防止の複製も明記）。
- JSON 読み込み（インポート）UI は未解決である。mojikumi 配下と `MojikumiStudioModal.tsx` に `handleImport` / `FileReader` / ファイル入力が存在しない。
- カスタム約物アキ量・禁則ルール編集 UI は未解決である。サイドバーの「アキ量」タブはプリセット選択ボタンのみ（`MojikumiSidebar.tsx:419-456`）。`handleSelectPreset`（`useMojikumiStudioState.ts:545-556`）はテーブル全体を差し替えるだけで、ルール単位の数値入力（min/optimal/max）は存在しない。「禁則設定」タブも禁則セット選択・ぶら下がりモード・段落字下げ・追い出し/追い込みの選択のみ（同:458-600付近）で、禁則文字集合の編集 UI はない。
- OpenType 設定への直接リンクは未解決である。`AppModalsHost.tsx:724` で `onOpenOpenTypeModal={() => openModal('openTypeFeatures')}` が渡されているが、`MojikumiStudioModal.tsx` はこの prop を分割代入しておらず未使用である。`types.ts:22-24` のコメントにも「モーダル内では未使用」と明記されている。モーダル内に「縦書き・合字設定へ移動」ボタンはなく、使われている遷移は試し打ちへの `onOpenTestPreview`（`MojikumiStudioModal.tsx:110-115`）のみである。

### 9. グリッド整列（ヒンティング）

#### 問題1：ステム検出ロジックの構造バグ（穴の誤膨張） — 解決済み

コミット 71579e1 で修正され、現行コードで確認できた。テストは未整備で、画面確認もしていないため、判定はコード読解の範囲にとどまる。

- 偶奇規則によるインク判定がある。`src/components/gridFitting/gridFittingEngine.ts:43-51` に `isPointFilledEvenOdd`（閉ポリゴンに含まれる回数を数え奇数なら塗り）が追加され、縦ステム（同:119-130）・横ステム（同:157-168）とも、候補区間の中点を重なり範囲内の3点（t=0.25/0.5/0.75）でサンプリングし、1点も塗りでなければ `continue` で除外する。閉ポリゴンは `sampleContourPoints(c, 8)` で標本化する（同:94-97）。これにより `口`・`日`・`H` の内側カウンターはステムと誤認されない構造になっている。最小線幅保証（`applyGridFittingToGlyph` 内、同:300-330付近）も修正後の `detectGlyphStems` を使うため、穴の拡張は起きない設計である。なお `closedPolygons` が空の場合は判定を素通しする（`isPointFilledEvenOdd` 先頭で `true` を返す）フォールバックがある。
- UPM 比例の幅範囲である。同:86-87 で `minStemU = Math.max(10, normalizedUpm * 0.015)`、`maxStemU = Math.max(minStemU + 1, normalizedUpm * 0.25)` である。UPM 1000 では 15〜250（旧固定値 15〜240を置換）、UPM 2048 では約 30.7〜512 で、ドキュメントの提案値（0.015〜0.25 UPM）と一致する。残る固定値は下限の `10` 単位フロアのみである。グルーピング閾値も `Math.max(normalizedUpm * 0.012, pxUnit * 0.25)` と UPM 連動である（同:102,141）。
- 注意点：`src/components/gridFitting/gridFittingEngine.test.ts` のテストは5件（空輪郭、矩形スナップ、カスタムメトリクス、ハンドル保持、狭ステム拡張）のみで、カウンター（口/日/H）や 2048 UPM のテストは存在しない。

#### 問題2：メトリクス非同期・表示フィルター不足・設定リセット — 部分的

- `lsb` 自動同期は解決済みである。`applyGridFittingToGlyph` の戻り値で `lsb: computeLsbFromContours(newContours, glyph.lsb ?? 0)` を返す（`gridFittingEngine.ts` 末尾付近）。`computeLsbFromContours` の import と併せて 71579e1 で導入された（`git log -S computeLsbFromContours` で同コミットを確認）。
- サイドバーの状態フィルタ・状態バッジは未解決である。`GridFittingSidebar.tsx` の一覧は文字・Unicode検索と「全表示/80文字に絞る」切替のみである。`useGridFittingState.ts:130-145` の `glyphList` も検索フィルタだけで、完了文字のみ／全対象／ピクセル判定のフィルタはない。バッジ類はロック済みタイルの小さな `Lock` アイコンとツールチップ（`GridFittingSidebar.tsx` タイル部）のみで、白紙・ピクセル専用グリフの区別表示はない。
- 設定の保持は未解決である。設定は `useGridFittingState.ts:52-59` の `useState` 初期値のみで、`gridFitting/` 配下と `GridFittingModal.tsx` に `localStorage` / `sessionStorage` は存在しない。モーダルを閉じると設定は初期値に戻る。Mojikumi側のような `persistedState` の仕組みもない。
- 一括適用時の Undo 原子化は未解決である。一括適用は `useGridFittingState.ts:228-229` で `commitBatchHistory(updatedUnicodes)` を呼ぶ。`commitBatchHistory`（`useUndoRedo.ts:690-`）はグリフごとに別々の `nextSequence()` を振り、`batchId` を付与しない。一方、原子的一括Undoは `commitAtomicBatch`（同:865-877）が共通 `seq` と共通 `batchId` を付与し、Undo時は `batchId` を見て `undoAtomicBatch` に分岐する（同:1545-1546）。`commitAtomicBatch` 自体は `App.tsx:1027` で `AppModalsHost` に渡されているが、`AppModalsHost.tsx` 内に `commitAtomicBatch` の記述はなく、グリッド整列モーダルには転送されていない。`GridFittingModal.tsx:22-32` が受け取るのは `commitHistory` と `commitBatchHistory` のみである。したがって一括整列の Undo は1文字ずつ戻る構造のままである。
- ロック保護はある。単体適用は `useGridFittingState.ts:170-177` でロック時にトースト警告して中断する。一括適用は同:206-213付近でロック済みをスキップして `skippedLockedCount` を数える。スキップ件数表示はトーストのみで、一括完了トーストに「ロック中の N 文字は保護のため除外」を含む（同:246-251）。対象ゼロ時も件数付き警告を出す（同:224-231）。モーダル・サイドバー内に常駐するスキップ件数表示はない。

### 10. JIS規格進捗（JIS進捗ダッシュボード＆ピル）

#### 問題1：完了基準の二重基準（真実の分裂） — 部分的

- 共通関数は存在し、JIS 進捗は使っている。`src/data/jisKanjiSets.ts:4,268` で `calculateJisProgress` が `isGlyphCompleted(g)` を使用する。`isGlyphCompleted`（`glyphCompletion.ts:29-35`）は「輪郭1個以上または塗りつぶしピクセル1個以上」である。ピル（`ProgressSummaryPill.tsx`）とダッシュボードの指標カードはどちらも `calculateJisProgress` を使うため、表示される％は一致する。作成グリッド・文字一覧タブも同関数を使う（`GlyphGridCard.tsx:44`、`useGlyphGridFilter.ts:286,312`、`characterListData.ts:151`）。
- しかし二重基準の実質は残る。`isGlyphCompleted` 自体が単純な存在チェックで、輪郭1個・ノード1個のグリフも「完成」になる。プロジェクト診断は `isGlyphCompleted` を一切使わず、`analyzeGlyphComplexity` と `classifyGlyphComplexity`（`src/utils/projectDiagnostics.ts`）で empty／draft／critically_low／low_complexity／complete を区別するため、診断で要補完の文字が JIS 進捗では完成扱いになる構図は変わっていない。JIS 側に「要確認（下書き・低複雑度）」の区分もない（フィルタは all／missing／completed のみ）。
- さらにダッシュボードは `calculateJisProgress` とは別に独自の `completedCharSet` をインラインで再実装している（`JisProgressDashboardModal.tsx:87-104`、hasVector／hasPixel を自前判定）。0/1 データでは結果は同じだが、定義が2か所にあり、将来の乖離リスクがある。

#### 問題2：検索・サムネイル・パフォーマンスの不足 — 未解決

- 検索は漢字1文字のみである。`JisProgressDashboardModal.tsx:134` は `list.filter((ch) => ch.includes(q))` のみで、区点番号（`16-01`）や Unicode（`U+XXXX`）では検索できない。タイルには区点（`kuTenStr`）が表示され、title には `U+XXXX` が含まれ、並び替えに区点順・Unicode 順もあるが、検索には使われていない（`getJisKuTenCode` は `jisKanjiSets.ts:367` にあり表示・ソート専用）。対照的に診断パネル側の検索は16進 Unicode にも一致する（`ProjectDiagnosticsPanel.tsx` の `hexMatch`）。
- サムネイルに自作グリフ SVG はない。JIS グリッドのタイルはシステムフォントの文字と区点文字列のみ（同モーダル `:470` 付近）で、`GlyphPreviewSvg`／輪郭解決の使用はない。
- パフォーマンスは、メモ化はあるが描画ごとの2回走査は残る。`progress`・`completedCharSet`・`rawList`・`filteredList`・`pagedList` はすべて `useMemo` 化されている（`:83,87,132,145,180`）。ただしステータスタブの件数表示がレンダーごとに非メモ化の全件走査を2回行う。`:388` の `rawList.filter((ch) => !completedCharSet.has(ch)).length` と `:402` の `rawList.filter((ch) => completedCharSet.has(ch)).length` である。`filteredList` のメモ化された絞り込みとは別に、描画のたびに2回の全件走査が発生する。`calculateJisProgress` 自体も3リスト（2,136＋2,965＋3,390 字）を走査するが `useMemo`（`project.glyphs` 依存）内に収まっている。ページングは180件単位である。

#### 問題3：他ツール連携・リスト出力の欠如 — 未解決

- 書き出しはない。`src/components/progress/` 内に copy／export／Clipboard への言及は0件である。`calculateJisProgress` は `missingChars` 配列を返すが、ダッシュボードはその `length` を件数表示に使うだけ（`:286,319,352`）で、リストのコピー・ダウンロード・JSON／テキスト出力はない。隣接機能として診断パネルに未完成リストのクリップボードコピーがある（`ProjectDiagnosticsPanel.tsx` の `handleCopyUnfinished`）が、対象は診断スコープ（基本和文／小学校配当／JIS 第1水準）であって JIS ダッシュボードの3規格リストではなく、JIS モーダルからは到達できない。
- 直接移動導線はない。`JisProgressDashboardModalProps`（`:26-33`）は `onSelectGlyph`／`onClose`／`onShowToast` のみで、品質チェック・プロジェクト診断を開く prop はない。`AppModalsHost.tsx:732` の `case 'jisProgress'` もそれらしか渡さない。移動手段は `handleJumpToChar`／`handleJumpToFirstMissing` によるエディタへのジャンプのみである。なお診断パネル自体は品質モーダル内のタブ（`FontQualityModal.tsx` の `mainView === 'diagnostics'`）として存在するが、JIS 側からの導線はない。

## P3（軽量・フラットUI）についての参考確認

P3 は機能別の問題点としては数えていないが、対象モーダルを横断して簡易確認した。`animate-` / `backdrop-blur` を使う箇所は対象モーダルに見つからなかった。`shadow-none` を明示する箇所が多く、フラット化は進んでいる。一方、モーダル枠自体はデスクトップ表示で `sm:shadow-2xl` を使う箇所が残る（`GlyphCompareModal.tsx:189`、`MojikumiStudioModal.tsx:86`、`GridFittingModal.tsx:123`）。`shadow-inner`（`KerningModal.tsx:1219,1497`）、`shadow-sm`（`MojikumiStudioModal.tsx:133`）、トグルの `transition-transform`（`GlyphCompareModal.tsx:283`）も残る。等幅数字（`tabular-nums`）は `WeightInterpolationModal.tsx`・`GlyphCompareModal.tsx`・`MojikumiStudioModal.tsx` にはあるが、対象モーダル全体への適用は未確認である。以上から P3 は部分的とみるのが妥当だが、モーダルごとの網羅確認はしていない。

## 未解決・部分的な項目の一覧

### P0（共通基盤）— すべて部分的

1. 一括Undoの原子化（batchId）：基盤はあるが、どのツールにも未接続。`commitAtomicBatch` の呼び出しは0件で、`AppModalsHost` が受け取りも転送もしていない。
2. ピクセル専用グリフの描画輪郭解決ヘルパー：共通ヘルパー `resolveSourceContours` / `resolveGlyphContoursForTools` は存在し、多くのツールで使われているが、カーニング表示層・品質サムネイル・グリフ比較の一覧・JISタイルが未対応で、呼び出し方の引数誤り（非 1000 UPM 時に既定値で解像）もある。
3. ロック保護ガード：共通ガードはなく、ツールごとの個別判定に分かれる。品質チェック・診断経路には判定がまったくない。

### 未解決（13件）

- §1-3 濁点・小書き合成：一括Undo未接続と設定リセット
- §3-2 ウェイト補間：一括Undoの分断とメトリクス非連動（配線欠落が核心）
- §4-2 カーニング調整：SVG表示範囲のクリップ（viewBox 固定・ガイド線なし・ドラッグなし）
- §4-3 カーニング調整：操作性とツール連携不足（差分サマリーなし・GPOS直結なし）
- §5-1 品質チェック：ロック保護無視と非安全Undo（診断の空追加は引数なし履歴登録で選択中グリフを誤記録）
- §6-1 グリフ比較：キャンセルボタンの破綻（スナップショット・ロールバックなし）
- §6-2 グリフ比較：拡大縮小（Scale）UIの完全欠落
- §7-1 縦書き・合字：出力スケールの乖離（プレビューが 1.35 固定）
- §7-2 縦書き・合字：空プレースホルダーの誤認（キー有無のみの判定）
- §8-1 文字組み・組版：プレビューコンパイルの欠落・スケールズレ・標準確認ダイアログ（サブセットから見出し・リード等が漏れる、`window.confirm` 残存）
- §8-2 文字組み・組版：縦書き `vert` 機能の強制無効化とぶら下げ判定漏れ（短冊行間係数 1.8 も未統一）
- §10-2 JIS規格進捗：検索・サムネイル・パフォーマンスの不足
- §10-3 JIS規格進捗：他ツール連携・リスト出力の欠如

### 部分的（18件）

- 共通基盤 P0：一括Undoの原子化、ピクセル輪郭解決ヘルパー、ロック保護ガード（上記3件）
- 共通基盤 P1：出力スケールと 1000 UPM 固定値、lsb / advanceWidth と palt 同期
- §1-1 濁点・小書き合成：ライブSVGプレビューの対象漏れ（上書き警告カウント表示なし）
- §2-1 サイズ・太さ統一：細幅文字・小文字の過度な強制拡大（`い`・`l`・`1` が保護対象外、プロポーショナル保護モードなし）
- §2-2 サイズ・太さ統一：ピクセル文字・ロック文字の扱い不備（非 1000 UPM 時の引数誤り、ピクセル破壊的変換が既定 ON）
- §2-3 サイズ・太さ統一：プレビューの情報不足と設定非保持（プレビュー情報はほぼ解決、設定保持は未接続）
- §3-3 ウェイト補間：マスター補間タブの検索不足とサイレント失敗（選択中ペアの警告はあり、件数警告・サムネイルなし、ピクセル ZIP は既定 OFF）
- §4-1 カーニング調整：描画対象とSVGプレビューの不整合（計算層は対応、表示層は未対応）
- §5-2 品質チェック：ピクセル文字の診断・修復・表示ズレ（診断は解決、修復・表示は未解決）
- §5-3 品質チェック：非同期バッチの競合状態と固定UPM（スキャンは対策済み、一括最適化は未対策、1600 分母とフッター文言が残る、グリフ比較への導線なし）
- §6-3 グリフ比較：プレビュー欠如・固定オフセット範囲・ピクセル漏れ（比較レイヤーのピクセル対応のみ解決）
- §7-3 縦書き・合字：GPOSタブの未配線と合字作成の不便さ（件数表示と登録後バッジはあり、直結ボタン・PUA自動提案・追加時警告なし。縦書きメトリクス履歴は概ね解決）
- §8-3 文字組み・組版：設定インポート・カスタムプリセット編集UIの欠落（JSON書き出しと `'custom'` キーは解決、インポート・ルール編集・OpenType直結は未解決）
- §9-2 グリッド整列：メトリクス非同期・表示フィルター不足・設定リセット（lsb 同期のみ解決）
- §10-1 JIS規格進捗：完了基準の二重基準（存在チェックは共通化、複雑度・下書きの区別は未共有、ダッシュボードが独自に再実装）

### 解決済み（3件）

- §1-2 濁点・小書き合成：`advanceWidth` 過小算出による右端はみ出し（式の修正・lsb 再計算・UPM 超過警告あり。右余白の上限 `min(lsb, 5% UPM)` と `lsb` の0クランプという留保あり）
- §3-1 ウェイト補間：UIフリーズと禁止ダイアログ使用（非同期 ZIP・プログレス・中止・インライン確認への置換。`compileFont` 自体は同期のため1ウェイト内はブロックする留保あり）
- §9-1 グリッド整列：ステム検出ロジックの構造バグ（偶奇規則によるインク判定と UPM 比例の幅範囲を 71579e1 で導入。カウンター・2048 UPM のテストはなく、コード確認のみ）

## 検証の限界と補足

- 画面での動作確認はしていない。テストの有無は §9-1 など一部で確認したが、全項目のテスト網羅は確認していない。
- 71579e1 は `commitAtomicBatch`・`glyphCompletion.ts`（新規）・各モーダルへの `persistedState`・`commitBatchHistory` の配管を追加したが、`AppModalsHost.tsx` を変更しておらず、ホスト側の接続漏れが §1-3・§2-3・§3-2・§9-2 の未解決の直接原因になっている。これは5つの検証すべてで同じ結論になった。
- 759eb57 はバージョン更新と他モーダル中心で、§5・§8・§9・§10 の対象ファイルに実質的な変更を含まず、§1・§2 の判定にも影響しない。
- ドキュメントの「ユーザー確認事項・確定方針」のうち、メトリクス自動同期（lsb 自動追従・advanceWidth 拡張トグル・要再計算バッジ）は部分的で、`lsb` 再計算は各ツールにあるが、advanceWidth 拡張トグルはウェイト補間のみ、要再計算バッジは存在しない。ピクセルグリフの一括ベクター変換の推奨既定（プレビュー表示＋スキップ通知）は、サイズ統一・ウェイト補間で既定が破壊的変換になっており、事前チェックでの明示選択もない。

# Variable Font (`fvar` / `gvar` / `STAT`) 仕様調査とプロトタイプ設計ノート

## 1. 背景と結論

本アプリは内部輪郭を 3 次ベジェ（CFF / `.otf` ベース）で保持し、`.ttf` 出力時に `ttfWriter.ts` で 2 次ベジェへ分割変換しています。OpenType バリアブルフォントは、以下の理由から **TrueType アウトライン（`glyf` + `loca` + `gvar`）** 方式がブラウザ互換性と軽量性の面で適しています。

- `CFF2` 形式は macOS / Linux / 一部ブラウザ環境や `opentype.js` での解釈・フォールバックに制約があります。
- TrueType `gvar` 形式は Windows / macOS / iOS / Android / 主要ブラウザ（Chrome, Safari, Firefox）で広くサポートされており、`ttfWriter.ts` のパイプラインをそのまま転用できます。

## 2. 必須 SFNT テーブル仕様

| テーブル | バージョン | 役割 | 本プロトタイプでの実装 |
| :--- | :--- | :--- | :--- |
| **`fvar`** | 1.0 | 可変軸（`wght`: 400〜700 等）と名前付きインスタンス定義 | `buildFvarTableBytes()` で 20B 軸レコード + 8B インスタンス列を生成 |
| **`STAT`** | 1.2 | スタイル属性・軸値マップ（OS/CSS での軸解決に使用） | `buildStatTableBytes()` で DesignAxis + Format 1 AxisValue 列を生成 |
| **`gvar`** | 1.0 | マスター間の各グリフ頂点座標デルタ（`dx`, `dy` + ファントム点 4 点） | `buildGvarTableBytes()` で Packed Points / Packed Deltas エンコード |
| **`HVAR`** | 1.0 (任意) | 水平メトリクスデルタ（送り幅が変わらない場合は省略可、`gvar` ファントム点で代替可能） | 将来対応候補 |

## 3. トポロジー整合性上の課題と解決策

1. **曲線変換時の頂点数不一致**: 2 マスター間で 3 次から 2 次への分割数が異なると、`gvar` デルタが破綻します。
   - 短期対策（実装済）: `compileVariableFontPrototype()` で両マスターの 2 次曲線化後の輪郭数・頂点数が一致するグリフのみ `gvar` へ書き込み、不一致グリフは警告表示してスキップします。
   - 本格対応方針: 2 マスターの 3 次ベジェから同一パラメータ分割数 `t` を共有して 2 次曲線化する共通サンプラーを導入し、全文字の 100% 互換性を確保します。
2. **軸追加の拡張性**: 現在はウェイト軸 `wght` の単軸プロトタイプです。幅軸 `wdth` やスラント軸 `slnt` を追加する場合は、`sharedTuples` に軸数分の `F2Dot14` 座標を追加することで同一 `buildGvarTableBytes` 構造を拡張できます。

# Font Creator Studio

[日本語](README.md) | [English](README.en.md)

A browser-based web application for creating handwritten and vector-designed Japanese and multilingual fonts—supporting Hiragana, Katakana, alphanumeric characters, symbols, Jinmeiyo Kanji, and JIS Kanji (Levels 1–4 and Joyo Kanji). It exports OpenType (`.otf`), TrueType (`.ttf`), WOFF2 (`.woff2`), Web Font Kits (`.zip`), Distribution Release Kits (`.zip`), Collections (`.ttc`), UFO (`.ufo.zip`), `.designspace`, and variable fonts.

- **Type**: Browser-based Web Application (PWA supported, works offline)
- **Input Support**: Mouse / Pen display / Stylus (Apple Pencil, etc.) / Touch gestures
- **Export Formats**: `.otf` / `.ttf` / `.woff2` / `.zip` (Web Font Kit & Distribution Release Kit) / `.ttc` / `.ufo.zip` / Variable Font / Type Specimen (HTML & PDF) / Handwriting Sheets (HTML & PDF)
- **Import Formats**: `.ttf` / `.otf` / `.woff` / `.woff2` / `.ttc` (face selection supported) / `.ufo.zip` / `.svg` / `.fontproj.json` / Images (JPG, PNG, SVG)
- **Built-in Databases**: 10,050 JIS Kanji (readings, stroke counts, IDS structural decompositions), 3,363 IVS variant kanji, 864 Jinmeiyo Kanji (updated for the 2026 legal revision), 290 Hentaigana, and 214 Kangxi radicals
- **Requirements**: Modern web browsers (Node.js 20.0.0+ or Bun 1.4.0+ for local builds)
- **Version**: 0.2.0
- **License**: MIT License (application source code)

## Table of Contents
- [Key Features](#key-features)
  - [1. PWA and Offline Support](#1-pwa-and-offline-support)
  - [2. Storage and History Management](#2-storage-and-history-management)
  - [3. Performance Optimization (Web Workers and Lazy Loading)](#3-performance-optimization-web-workers-and-lazy-loading)
  - [4. Drawing, Vector Editing, and Character Panel](#4-drawing-vector-editing-and-character-panel)
  - [5. Built-in Pen Styles (25 Presets)](#5-built-in-pen-styles-25-presets)
  - [6. Built-in Japanese Character, Dictionary, IVS, and IDS Databases](#6-built-in-japanese-character-dictionary-ivs-and-ids-databases)
  - [7. Guides, Grids, and Reference Tracing](#7-guides-grids-and-reference-tracing)
  - [8. Printable Handwriting Sheets and Scan Import](#8-printable-handwriting-sheets-and-scan-import)
  - [9. Typography, OpenType, and Font I/O](#9-typography-opentype-and-font-io)
  - [10. Merging, Inspection, and Adjustment Studios](#10-merging-inspection-and-adjustment-studios)
- [Workflow Examples](#workflow-examples)
- [Safety and Resource Limits](#safety-and-resource-limits)
- [Terminology](#terminology)
- [Usage and Shortcuts](#usage-and-shortcuts)
- [Installation and Build](#installation-and-build)
- [Project Structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [Notes](#notes)
- [License](#license)

---

## Key Features

### 1. PWA and Offline Support
- **Cache Management**: Uses a Service Worker (`vite-plugin-pwa`) to cache HTML, JavaScript, CSS, font data, and WASM assets locally so editing continues seamlessly offline.
- **Update Data Protection**: Flushes unsaved edits to IndexedDB before applying an update reload; aborts reload and alerts the user if persistence fails.
- **Google Fonts Runtime Caching**: Caches reference Google Fonts fetched while online with a `CacheFirst` strategy for offline tracing.
- **PWA Installation and Offline Indicator**: Installable on Chrome, Edge, Safari (iOS / iPadOS), and Android with live connection status indicators.

### 2. Storage and History Management
- **IndexedDB Differential Store**: Separates storage per glyph and writes only modified glyphs, preventing storage spikes and `QuotaExceededError` even on 10,000-kanji JIS projects.
- **Serialized Async Queue**: Serializes auto-save, cleanup, and storage clear operations to prevent race conditions and corruption.
- **Pointer-Aware Auto-Save Deferral**: Defers auto-save while dragging strokes, moving nodes, or adjusting metrics, committing safely after interaction ends.
- **Local Folder Sync (File System Access API)**: Links directly to a local folder in supported desktop browsers for automatic saving and manual synchronization.
- **Per-Glyph History (Undo / Redo)**: Tracks editing history per Unicode glyph and atomic batch operations so histories never bleed across character switches.
- **Backup Snapshots and Project Files**: Supports versioned local snapshots in IndexedDB and `.fontproj.json` export/import.

### 3. Performance Optimization (Web Workers and Lazy Loading)
- **Web Worker Offloading and Reuse**: Offloads font compilation, live preview compilation, WOFF2 compression, and 5-weight batch ZIP export to Web Workers with cancellation support, reusing idle workers briefly (30s) and disposing immediately on error/cancel.
- **Lazy-Loaded Japanese Databases**: Loads the 10,050-kanji dictionary, CJKVI-IDS structural decomposition table, and 3,363-kanji Unicode IVS dataset via dynamic `import()` only when needed, keeping initial bundle size fast.
- **rAF Batching and Stroke Thinning**: Batches canvas, scratchpad, and pressure gauge updates via `requestAnimationFrame`, and thins long strokes consistently between preview and commit.
- **Completion Cache and Virtual Scrolling**: Uses completion caches, buffered metrics editing, and virtualized grids (10,050 radical-grouped kanji) for smooth scrolling.

### 4. Drawing, Vector Editing, and Character Panel
- **Character Panel ("Creation Grid" / "Character Catalog" tabs)**:
  - **Creation Grid**: Supports category filters, pagination, density switching, pinning, width presets, drag resizing, and context / long-press menus.
  - **Character Catalog (21 Groups)**: Includes Hiragana, Katakana, ASCII, fullwidth alphanumerics, punctuation/symbols (Levels 1–4), Joyo Kanji, Jinmeiyo Kanji, JIS Levels 1–4 (with radical index and virtual scrolling), Kangxi radicals, halfwidth Katakana, vertical forms, ligatures, Hentaigana, and PUA Gaiji with ghost glyph previews.
- **Incremental Multi-Criteria Search**: Searches by character, Unicode (`U+3042`), radical name (`さんずい`), kana reading (`あい` → `愛`), stroke count (`13画`), and variant queries (`旧字` / `新字` / `jis90` / `jis2004` / `ivs` / `異体:剣`).
- **Brush Tool (`B`)**:
  - High-density pointer capture via `getCoalescedEvents()`, Catmull-Rom spline interpolation, and stabilization (`High` / `Normal` / `Low` / `OFF`).
  - Stylus pressure sensitivity (Apple Pencil supported), sensitivity modes, and cubic Bezier pressure curves (`minThreshold` / `maxThreshold`), including stationary press-in/release capture and consistent pressure blending in straight-line mode (`Shift` + drag).
  - Non-zero fill winding (`fillRule="nonzero"`) and custom preset import/export.
- **Pen Tool (`P`)**:
  - Cubic Bezier path drawing (click for corner, drag for smooth handles) with subtoolbar and keyboard actions (`Enter`, `Shift` + `Enter`, `Backspace`, `Delete`, `Esc`, and closing at the start point).
- **Select (`V`) / Node Edit (`A`) / Eraser (`E`) / Fill (`K`) / Shapes (`R` / `O`) / Ruler (`M`)**:
  - Customizable arrow-key nudging, `Shift` + click multi-selection, `C` to toggle smooth/corner nodes, quadratic/cubic Bezier conversion, boolean path operations (union, intersection, difference), simplification, outlining, and smoothing.
- **Smart Snapping**:
  - Snaps to Em square (1000×1000), Kanji frame (850×850), Kana frame (780×780), baseline, cap height, ascender, descender, centerlines, and nearby nodes (4–24 px sensitivity).

### 5. Built-in Pen Styles (25 Presets)
| Category | Styles |
| :--- | :--- |
| **Pen (`pen`)** | Water-based Marker / Rounded Pen / Fountain & G-Pen / Sharp Manga G-Pen / Round Marker / Gel Ballpoint / Mapping Nib |
| **Natural & Brush (`natural`)** | Ink Pool Brush / Calligraphy Brush / Mincho Contrast Brush / Crayon Wide Brush / Fine Pencil / Bristle Brush / Reed & Bamboo Pen / Detail Liner |
| **Chisel & Calligraphy (`chisel`)** | Reisho Broad Chisel / Flat Calligraphy / Flat Marker & Ribbon |
| **Special & Geometric (`special`)** | Square Nib / Rounded Square Nib / Pixel Brush / Polygon Pen / Organic Wobbly Hand / Double-Line Pen / Dashed & Dotted Pen |

### 6. Built-in Japanese Character, Dictionary, IVS, and IDS Databases
| Database | Coverage & Sources | Primary Integration |
| :--- | :--- | :--- |
| **Character Catalog (21 Groups)** | Hiragana (86), Katakana (90), ASCII/Fullwidth Alnum (62+62), Symbols 1–4 & Halfwidth (1,223), Joyo (2,136), Jinmeiyo (864), JIS Levels 1–4 (10,050), Kangxi Radicals (214), Halfwidth Kana (63), Vertical Forms (27), Ligatures (6), Hentaigana (290 with reading & source kanji cues), Gaiji (64) | Character Panel & Progress Dashboard |
| **Jinmeiyo Kanji** | **864 kanji** (includes `'勒'` `U+52D2` added in the June 26, 2026 Ministry of Justice revision, zero Joyo overlap) | Character Catalog & Progress Dashboard |
| **Kanji Reading & Stroke Dictionary** | **10,050 JIS kanji** (10,032 On/Kun readings + 10,050 stroke counts from `KANJIDIC2` + `Unihan`) | Kana reading & `N画` search + hover tooltips |
| **IVS / JIS90-2004 / Old-New Variants** | **3,363 base kanji** (Unicode `IVD_Sequences.txt` `Adobe-Japan1` & `Moji_Joho`), Shinjitai⇔Kyujitai (362 / 364), AJ1 JIS90/2004 pairs (252), NFC compatibility normalization | `IvsVariantManagerModal` search, filtering & variant navigation |
| **CJKVI IDS Decomposition DB** | **All 10,050 JIS kanji** with variant-aware component lookup (`水`/`氵`, `人`/`亻`, `艸`/`艹`, `辵`/`辶`, etc.) | `RadicalStudioModal` structural search & automatic placement inference (`hen`/`tsukuri`/`kanmuri`/etc.) |
| **Extended Kana & NFD Sequences** | Reverse small-kana completion (`ゕ`, `ゖ`), Ainu Katakana Extensions (`U+31F0..U+31FF`), Small Kana Extensions (`U+1B132..U+1B167`), archaic NFD dakuten kana (`ヷ`–`ヺ`, `ゞ`, `ヾ`), and 13 JIS X 0213 half-voiced kana sequences (`か゚`–`ト゚`) | Kana Synthesis, OpenType `ccmp`, and Quality Checks |

### 7. Guides, Grids, and Reference Tracing
- **Construction Frames and Grids**: Em square, Kanji/Kana frames, cross grid, 2×2, 3×3, 4×4, 8-sector grids, and custom guides dragged from rulers.
- **Adjacent Glyph Comparison and Tracing**: Overlays adjacent/reference glyphs, supports drag-and-drop or clipboard image tracing (JPG / PNG / SVG), and includes bundled reference fonts (`Noto Serif JP`, etc.) with SIL OFL 1.1 license inspection.

### 8. Printable Handwriting Sheets and Scan Import
- **Printable Sheets (`HandwritingSheetModal`)**: Generates paginated HTML / PDF handwriting worksheets for preset sets or custom strings with selectable guide grids.
- **Batch Scan Import**: Detects corner fiducial markers from scanned/photographed sheets, corrects 90° orientation, slices cells, and auto-vectorizes outlines directly into glyphs.

### 9. Typography, OpenType, and Font I/O
- **Export Formats**:
  - `.otf` (OpenType CFF), `.ttf` (TrueType), `.woff2`, and Web Font Kits (`.zip` with WOFF2, fallback fonts, `@font-face` CSS, and preview HTML).
  - **Distribution Release Kit (`.zip`)**: Generates `LICENSE.txt` (`SIL OFL 1.1`, `MIT`, `Apache 2.0`, or custom) and `README.txt` bundled with selected font binaries and an HTML type specimen.
  - **Pre-Release Audit (`ReleaseAuditSection`)**: Automatically checks metadata, required glyphs, path issues, and metrics before export with one-click jumps to problematic glyphs or settings.
  - **TTC Collection Export**: Bundles multiple weights/styles into a single `.ttc` file with shared-table deduplication (TTF or OTF base).
  - **UFO (`.ufo.zip`) & Designspace**: Imports/exports Unified Font Object archives and supports `.designspace` definitions for cross-tool interoperability.
  - **Subsetting and Scaling**: Exports full sets, Kana+Alnum, Joyo, JIS1, JIS2, or custom text with scale presets (`100%`, `135%`, custom), overlap removal, and automatic sidebearing balancing.
- **Font Import**:
  - Imports `.ttf`, `.otf`, `.woff`, `.woff2`, `.ttc` (via `TtcFacePickerModal`), `.ufo.zip`, `.svg`, and `.fontproj.json`, restoring glyphs, metrics, kerning, and OpenType tables.
- **OpenType Features (`OpenTypeFeaturesModal`)**:
  - Vertical substitution (`vert` / `vrt2`), ligatures (`liga` / `dlig`), automatic NFD `ccmp` dakuten/handakuten composition, contextual alternates (`calt`), stylistic sets (`ss01`–`ss20`), class/pair kerning (`GPOS`), proportional & punctuation spacing (`palt` / `vpal` / `halt` / `vhal` / `chws` / `vchw`), anchors, and raw FEA editing.
- **Type Specimen Output**:
  - Printable A4 specimen sheets (PDF print or standalone HTML) with 4 sample text presets (`Iroha`, `Ihatov`, `Pangram`, or custom text).
- **Mojikumi Studio (`MojikumiStudioModal`) and Live Typing Preview**:
  - Five Japanese typesetting layouts (book spread, 400-character manuscript grid, magazine columns, poem strip, spacing comparison) with kinsoku and punctuation spacing rules.

### 10. Merging, Inspection, and Adjustment Studios
- **Pixel Font Studio (`PixelFontStudioModal`)**: Grid-based pixel glyph drawing with vector outline conversion on export.
- **Radical Studio (`RadicalStudioModal`)**: Reusable radical parts with live propagation, IDS structural component search, and automatic placement inference.
- **Kana Synthesis (`GlyphSynthesisModal`)**: Batch-generates voiced, semi-voiced, and small kana glyphs from base glyphs.
- **IVS Variant Manager (`IvsVariantManagerModal`)**: Searches 3,363 Unicode IVD entries (`Adobe-Japan1` / `Moji_Joho`), filters JIS90/2004 & Old/New kanji relations, and manages IVS glyphs.
- **Font Merge (`FontMergeModal`)**: Combines glyphs from an external font (TTF / OTF / WOFF / WOFF2 / UFO / `.fontproj.json`) by Unicode script range with scale normalization and conflict handling.
- **Weight Interpolation & Variable Fonts (`WeightInterpolationModal`)**: Generates 5-step weight families (ZIP), supports 2-master morphing with topology compatibility checks, and exports multi-axis variable fonts (`wght`, `wdth`, `slnt`, `opsz`).
- **Ink Density Balancing (`InkDensityModal`)**: Analyzes ink coverage ratio by script category, highlights light/heavy outliers, and applies corrective weight adjustments.
- **Batch Normalize (`BatchNormalizeModal`)**: Normalizes size, stroke weight, and alignment across multiple glyphs at once.
- **Image Tracing & SVG Import (`SvgVectorizerModal` / `TraceSettingsModal`)**: Vectorizes raster images or imports SVG paths into 1000 UPM font coordinates.
- **Quality Check, Diagnostics, Density Heatmap & Precision Inspector**: Detects and fixes missing extrema, winding errors, self-intersections, duplicate points, and excessive nodes, plus interactive node density heatmaps and coordinate inspection.
- **Grid Fitting / JIS Progress Dashboard / Glyph Comparison**: Stem-based grid fitting, JIS 1–4 / Joyo / Jinmeiyo progress tracking, and multi-glyph overlay comparison.
- **Metrics and Preferences**: Dedicated metrics window, per-device input profiles, 7 themes (`light`, `dark`, `sepia`, `warm`, `nord`, `monochrome`, `system`), customizable shortcuts, focus mode (`F`), multi-touch gestures, and palm rejection.

---

## Workflow Examples

1. **Create a Handwritten Font from Paper or Tablet**: Print a worksheet in *Handwriting Sheet* -> scan & auto-vectorize -> synthesize voiced/small kana -> export.
2. **Scale up JIS Kanji via Radicals & IDS**: Draw base radicals in *Radical Studio* -> search matching kanji via IDS (`水` -> `海・泳・河`) & batch-place -> balance visual weight in *Ink Density*.
3. **Create a Hybrid / Modified Font**: Import `.otf`/`.ttf`/`.woff2`/`.ttc` -> merge Latin/Kana/Kanji ranges in *Font Merge* -> run *Pre-Release Audit* & *Type Specimen* -> ship a *Release Kit*.

---

## Safety and Resource Limits

| Area | Limit / Safeguard |
| :--- | :--- |
| Font file import (`.ttf` / `.otf` / `.woff` / `.woff2` / `.ttc`) | Source file size capped at **30 MB** |
| WOFF2 decompression | Both declared and decoded sizes capped at **100 MB** |
| TTC collection parsing | Max **256** font faces (`numFonts`) |
| SVG `<use>` expansion | Max **250** recursive expansions with contour guard |
| Radical Studio import | SVG capped at **1 MB**; JSON import capped at **15 MB** |
| UFO (`.ufo.zip`) import | Plist depth capped at **32**; rejects path traversal (`..`, `.`, `\`) in `layercontents.plist` |
| Specimen HTML export | Skips inline font embedding above **15 MB** (falls back to SVG glyph outlines) |
| JSON parsing | Prototype-pollution-safe `parseJsonSafe` parser |
| Modal accessibility | `ModalShell` `aria-labelledby` linkage and `aria-hidden="true"` backdrop |

---

## Terminology

- **UPM (Units Per Em)**: Coordinate resolution of the Em square (`1000 UPM` standard).
- **Em Square (Virtual Body)**: The `1000×1000` design square allocated to each glyph.
- **Body Frame (Jizura)**: Inner target box (`850×850` for Kanji, `780×780` for Kana).
- **Sidebearings (LSB / RSB)**: Left and right horizontal margins controlling character spacing.
- **Bezier Curve**: Cubic Bezier curves defined by anchor points and directional handles.
- **IDS (Ideographic Description Sequence)**: Unicode structural decomposition notation (`⿰`, `⿱`, etc.).
- **IVS (Ideographic Variation Sequence)**: Base kanji + variation selector (`VS17`–`VS256`) distinguishing subtle glyph shapes.
- **NFD / ccmp**: OpenType substitution composing base kana + combining mark (`U+3099` / `U+309A`) into precomposed glyphs.
- **UFO (Unified Font Object)**: Open directory/ZIP interchange format for font sources.

---

## Usage and Shortcuts

Press `?` inside the application to view the interactive help guide and shortcut reference (disabled while typing in an input field). Key bindings and nudge steps can be customized in *Preferences*.

### Basic Workflow
1. Select a character (e.g., `"あ"`) from the left character panel (Kanji can also be searched by reading or stroke count such as `13画`).
2. Draw outlines inside the body frame using the Brush Tool (`B`) or Pen Tool (`P`).
3. Double-click an outline with Select (`V`) to refine nodes/handles, then press `Shift` + `Alt` + `S` (or use *Metrics*) to set sidebearings.
4. Verify spacing and density in *Typing Preview*, *Kerning*, and *Ink Density*.
5. Open *Font Export* to review the *Pre-Release Audit* and download your font or release kit.

### Main Keyboard Shortcuts
| Key | Action |
| :--- | :--- |
| `B` / `P` / `V` / `A` / `E` / `K` / `R` / `O` / `M` | Switch drawing and editing tools |
| `[` / `]` (`Shift` + `[` / `]`) | Decrease / increase brush size (or eraser size) |
| `Shift` + Drag | Draw straight lines (horizontal, vertical, or 45°) |
| `Arrow Keys` | Nudge selected elements (default 1 / `Shift` 10 / `Alt` 0.1 units) |
| `C` | Toggle last pen node sharp/smooth / toggle selected smooth & corner node |
| `Enter` / `Shift` + `Enter` | Confirm open or closed pen path / navigate glyphs |
| `Ctrl` / `Cmd` + `Z` / `Shift` + `Z` / `Y` | Undo / Redo |
| `Ctrl` / `Cmd` + `S` | Save current work to browser storage |
| `Alt` + `S` / `Shift` + `S` / `Shift` + `Alt` + `S` | Simplify path / smooth stroke / auto-space sidebearings |
| `Space` + Drag / `Ctrl` / `Cmd` + Wheel | Pan canvas / zoom around pointer (`10%–3200%`) |
| `0` / `1` / `W` / `+` / `-` | Fit view / 100% / fit width / zoom in / zoom out |
| `F` / `H` / `G` / `N` | Focus mode / crosshair / grid / node visibility |
| `Shift` + `O` / `Alt` + `O` / `Alt` + `W` | Toggle outline and filled view |

---

## Installation and Build

### Web App (PWA)
1. Open the hosted URL in a modern browser.
2. Add to home screen / install via your browser's PWA menu for offline use.

### Local Development
- **Node.js / npm**: Node.js `>= 20.0.0` (`package.json` `engines.node`)
- **Bun**: Bun `>= 1.4.0` (`bun.lock` included)
- **Tech Stack**: React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Lucide Icons, `opentype.js` 2, `paper`, `woff2-encoder`, `jszip`, `vite-plugin-pwa`, Vitest 5, jsdom, `@napi-rs/canvas`

```bash
npm install          # or: bun install
npm run dev          # start dev server on port 3000
npm run typecheck    # TypeScript check (tsc --noEmit) / npm run lint
npm run test         # run full Vitest suite (or test:font / test:path / test:utils / test:hooks / test:canvas / test:studio / test:components)
npm run build        # production build -> dist/
```

---

## Project Structure

- `scripts/` — Data generation & icon scripts (`generate-kanji-dictionary.mjs`, `generate-kanji-ids.mjs`, `generate-kanji-variants-and-ivs.mjs`, etc.)
- `src/components/` — Canvas layers, Character Grid/List, Modals (Export, Release Audit, Font Merge, Ink Density, IVS Manager, Mojikumi, OpenType, Pixel Studio, Radical Studio, Weight Interpolation, etc.)
- `src/data/` — JIS Levels 1–4, Joyo, Jinmeiyo (864), Kanji Dictionary, CJKVI-IDS, Unicode IVD/Variants, Extended Kana Pairs, Hentaigana, Kangxi Radicals, Symbols
- `src/utils/` — Font compiler (`otf`/`ttf`/`woff2`/`ttc`/`ufo`/`designspace`/variable), OpenType (`GSUB`/`GPOS`/`FEA`), path & brush geometry, quality & ink density analysis, IndexedDB storage, File System sync
- `src/workers/` — Web Workers for non-blocking font compilation & compression

---

## Troubleshooting

- **Q. Will clearing browser data erase my projects?**
  - Yes. Projects live in browser IndexedDB. Export `.fontproj.json` backups regularly or enable local folder sync in supported browsers.
- **Q. Stylus pressure is not changing stroke width.**
  - Check that pressure sensitivity in the Brush subtoolbar/status bar is not `OFF`. Geometric/marker styles (such as Square Nib, Round Marker, Pixel Brush, Double-Line Pen, etc.) default to `OFF`.
- **Q. Kanji reading or stroke queries do not match immediately.**
  - The 10,050-kanji dictionary loads lazily on first Kanji tab switch or search input (~hundreds of ms), after which searches are instant.
- **Q. Specimen HTML falls back to system fonts.**
  - Fonts larger than 15 MB omit base64 embedding to avoid browser stalls and render SVG glyph outlines instead.

---

## Notes

- Built with generative AI assistance; pull requests for bug fixes and improvements are welcome.
- The author assumes no responsibility for any damages resulting from use of this software.

---

## License

- **Application Source Code**: MIT License (Copyright (c) 2026 🈂️行, [LICENSE](LICENSE))
- **Exported Font Data**: Copyright belongs to the creator of the glyphs and may be used for commercial or non-commercial purposes (when importing/merging external fonts, follow the original font's license).
- **Bundled Data Sources**: Generated from open standards and datasets including Unicode Unihan / IVD Sequences, EDRDG KANJIDIC2, CJKVI IDS, and the Japanese Ministry of Justice Jinmeiyo Kanji list.

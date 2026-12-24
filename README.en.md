# Font Creator Studio

[日本語](README.md) | [English](README.en.md)

A browser-based web application for creating handwritten and vector-designed Japanese and multilingual fonts, supporting Hiragana, Katakana, alphanumeric characters, symbols, and JIS Kanji (Levels 1–4 and Kyoiku Kanji). It exports OpenType (`.otf`), TrueType (`.ttf`), WOFF2 (`.woff2`), Web Font Kits (`.zip`), TrueType/OpenType Collections (`.ttc`), and variable fonts.

- **Type**: Browser-based Web Application (PWA supported)
- **Input Support**: Mouse / Pen display / Stylus (including Apple Pencil) / Touch gestures
- **Export Formats**: `.otf` / `.ttf` / `.woff2` / `.zip` (Web Font Kit) / `.ttc` / Variable Font
- **Import Formats**: `.ttf` / `.otf` / `.woff` / `.woff2` / `.svg` / `.fontproj.json`
- **Requirements**: Modern web browsers (Node.js 20.0.0+ or Bun 1.4.0+ for local builds)
- **Version**: 0.2.0
- **License**: MIT License (application source code)

## Key Features

### 1. PWA and Offline Support
- **Cache Management**: Uses a Service Worker (`vite-plugin-pwa`) to cache HTML, JavaScript, CSS, font data, and WASM assets locally so the editor continues to work offline.
- **Google Fonts Runtime Caching**: Caches reference Google Fonts fetched while online with a `CacheFirst` strategy for offline tracing.
- **PWA Installation and Connection Status**: Supports installation on Chrome, Edge, Safari (iOS / iPadOS), and Android, and displays offline status indicators in the interface.

### 2. Storage and History Management
- **IndexedDB Differential Store**: Separates storage per glyph and writes only modified glyphs, preventing storage spikes and `QuotaExceededError` even on large JIS projects.
- **Pointer-Aware Auto-Save Deferral**: Defers auto-save while dragging strokes, moving nodes, or adjusting metrics, committing changes safely after interaction ends.
- **Local Folder Sync (File System Access API)**: Links directly to a local folder in supported browsers for automatic saving and manual synchronization.
- **Per-Glyph History (Undo / Redo)**: Tracks editing history per Unicode glyph and atomic batch operations so histories do not mix when switching characters.
- **Backup Management and File I/O**: Supports versioned local snapshots in IndexedDB as well as project file (`.fontproj.json`) export and import.

### 3. Performance Optimization (Web Workers and Caching)
- **Web Worker Offloading**: Offloads heavy tasks such as font compilation, live preview binary generation, WOFF2 compression, and 5-weight batch ZIP generation to Web Workers with cancellation support.
- **Lightweight Previews and Completion Cache**: Uses glyph completion caching, buffered metrics updates, and virtualized scrolling in the character catalog (supporting 10,050 radical-indexed characters).

### 4. Drawing, Vector Editing, and Character Panel
- **Character Panel ("Creation Grid" / "Character Catalog" tabs)**:
  - **Creation Grid**: Supports category filters, pagination, card density switching, pinning, width presets, drag resizing, and context / long-press menus.
  - **Character Catalog**: Lists Hiragana, Katakana, ASCII, Japanese punctuation, Joyo Kanji, and JIS Levels 1–4 with radical indexing and virtualized scrolling.
- **Brush Tool (`B`)**:
  - Catmull-Rom spline stroke interpolation with configurable stabilization (`High` / `Normal` / `Low` / `OFF`).
  - Stylus pressure sensitivity (Apple Pencil supported), sensitivity presets, and pressure curve customization.
  - Includes Calligraphy, Fountain Pen, G-Pen, Flat Marker / Ribbon, Round Pen, and Sketch Pencil presets, plus custom preset management.
  - Handles overlapping stroke fills with `fillRule="nonzero"`.
- **Pen Tool (`P`)**:
  - Cubic Bezier path drawing with click-for-corner and drag-for-smooth-handle placement.
  - Supports toolbar actions and keyboard controls (`Enter`, `Shift` + `Enter`, `Backspace`, `Delete`, `Esc`, and closing at the start point).
- **Select (`V`) / Node Edit (`A`) / Eraser (`E`) / Fill (`K`) / Shapes (`R` / `O`) / Ruler (`M`)**:
  - Arrow-key nudging with customizable step sizes, `Shift` + click multi-selection, `C` to toggle smooth/corner nodes, and quadratic/cubic Bezier conversion.
  - Path boolean operations (union, intersection, difference), simplification, stroke outlining, and smoothing.
- **Smart Snapping**:
  - Snaps to Em square (1000×1000), Kanji body frame (850×850), Kana body frame (780×780), baseline, cap height, ascender, descender, centerlines, and other nodes (adjustable sensitivity from 4 to 24 px).

### 5. Guides, Grids, and Reference Tracing
- **Construction Frames and Grids**: Em square, Kanji/Kana frames, cross grid, 2×2, 3×3, 4×4, 8-sector grids, and custom guides placed from rulers.
- **Adjacent Glyph Comparison and Tracing**: Overlays adjacent or reference glyphs, supports drag-and-drop or clipboard image tracing (JPG / PNG / SVG), and includes built-in reference fonts with SIL OFL 1.1 license notices.

### 6. Typography, OpenType, and Font Export
- **Export Formats**:
  - Generates `.otf` (OpenType CFF), `.ttf` (TrueType), `.woff2`, and Web Font Kits (`.zip` containing WOFF2, fallback fonts, `@font-face` CSS, and a preview HTML file).
  - **TTC Collection Export**: Bundles multiple weights or styles (e.g., Light, Regular, Medium, Bold, Italic) into a single `.ttc` file with shared-table deduplication (TTF or OTF base).
  - **Subsetting and Scaling**: Supports full or custom text subsets, scale presets (`100%`, `135%`, custom), overlap removal, and automatic sidebearing balancing.
- **OpenType Features (`OpenTypeFeaturesModal`)**:
  - Supports vertical substitution (`GSUB vert`), ligatures (`liga` / `dlig`), contextual alternates (`calt`), stylistic sets (`ss01`–`ss20`), class/pair kerning (`GPOS`), proportional metrics (`palt` / `vpal`), anchor positioning, and raw FEA rule editing.
- **Type Specimen Output**:
  - Generates printable A4 specimen sheets (PDF print or standalone HTML download) with four sample text presets.
- **Mojikumi Studio (`MojikumiStudioModal`) and Live Typing Preview**:
  - Provides five typesetting layouts (book spread, 400-character manuscript grid, magazine columns, poem strip, and spacing comparison) with kinsoku and punctuation spacing controls.

### 7. Additional Tools and Quality Inspection
- **Pixel Font Studio**: Grid-based pixel glyph drawing with vector outline export.
- **Radical Studio and Component References**: Registers reusable radical components with live propagation to derived Kanji glyphs.
- **Weight Interpolation and Variable Fonts**: Generates 5-step weight families (ZIP), supports 2-master morphing with topology compatibility checks, and exports variable fonts.
- **Image Tracing and SVG Import**: Extracts contours from bitmap images or imports SVG paths into the 1000 UPM coordinate system.
- **Quality Check, Diagnostics, and Density Heatmap**: Detects and fixes missing extrema, inconsistent winding directions, self-intersections, duplicate vertices, and excessive nodes, with density heatmaps and batch simplification.
- **Grid Fitting and Hinting / JIS Progress Dashboard / Glyph Comparison**: Stem-based grid fitting, JIS completion tracking, and multi-glyph overlay comparison.
- **Metrics and Preferences**: Dedicated metrics window, device-specific input profiles, 7 color themes (`light`, `dark`, `sepia`, `warm`, `nord`, `monochrome`, `system`), customizable keyboard shortcuts, focus mode (`F`), multi-touch gestures, and palm rejection.

## Terminology

- **UPM (Units Per Em)**: The coordinate resolution of the Em square. This application uses 1000 UPM as its standard unit grid.
- **Em Square (Virtual Body)**: The 1000×1000 square design frame allocated for each glyph.
- **Body Frame (Jizura)**: The recommended inner area where strokes should fit (850×850 for Kanji and 780×780 for Kana).
- **Sidebearings (LSB / RSB)**: Horizontal margins to the left and right of a glyph outline that control spacing between neighboring characters.
- **Bezier Curve**: A parametric curve defined by anchor points and directional handles. This application uses cubic Bezier curves for outline authoring.

## Usage

Press `?` inside the application to open the help guide and shortcut modal (disabled while an input field has focus). Key bindings and nudge distances can be customized under the key settings tab in Preferences.

### Basic Workflow
1. Select a character (for example, "あ") from the left character panel.
2. Draw outlines inside the body frame using the Brush Tool (`B`) or Pen Tool (`P`).
3. Double-click an outline with the Select Tool (`V`) to adjust nodes and handles, and press `Shift` + `Alt` + `S` (or use the Metrics panel) to set sidebearings.
4. Check glyph balance and spacing in the Typing Preview and Kerning & Spacing windows.
5. Open Font Export from the header to preview settings and download the generated font file.

### Main Keyboard Shortcuts
| Key | Action |
| :--- | :--- |
| `B` / `P` / `V` / `A` / `E` / `K` / `R` / `O` / `M` | Switch drawing and editing tools |
| `[` / `]` (`Shift` + `[` / `]`) | Decrease / increase brush size (or eraser size) |
| `Shift` + Drag | Draw straight lines (horizontal, vertical, or 45 degrees) |
| `Arrow Keys` | Nudge selected elements (default 1 / `Shift` 10 / `Alt` 0.1 units) |
| `C` | Close pen path / toggle smooth and corner node |
| `Enter` / `Shift` + `Enter` | Confirm open or closed pen path / navigate glyphs |
| `Ctrl` / `Cmd` + `Z` / `Shift` + `Z` / `Y` | Undo / Redo |
| `Ctrl` / `Cmd` + `S` | Save current work to browser storage |
| `Alt` + `S` / `Shift` + `S` / `Shift` + `Alt` + `S` | Simplify path / smooth stroke / auto-space sidebearings |
| `Space` + Drag / `Ctrl` / `Cmd` + Wheel | Pan canvas / zoom around pointer (`10%–3200%`) |
| `0` / `1` / `W` / `+` / `-` | Fit view / 100% / fit width / zoom in / zoom out |
| `F` / `H` / `G` / `N` | Focus mode / crosshair / grid / node visibility |
| `Shift` + `O` / `Alt` + `O` / `Alt` + `W` | Toggle outline and filled view |

## Installation and Build

### Installation (Using as a Web Application)
1. Open the hosted URL in a modern browser.
2. To work offline, install the application as a PWA from your browser menu or install prompt.

### Build Steps (Local Development)

#### Requirements
- **Node.js / npm**: Node.js 20.0.0 or later (per `engines.node >= 20.0.0` in `package.json`)
- **Bun**: Bun 1.4.0 or later (`bun.lock` included, also used in `.github/workflows/deploy.yml`)

#### Tech Stack
- **Frontend**: React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Lucide Icons
- **Font and Geometry**: `opentype.js` 2, `paper` (Paper.js), `woff2-encoder`, `jszip`
- **PWA and Testing**: `vite-plugin-pwa`, Vitest 5, jsdom, `@napi-rs/canvas`

#### Commands (npm / Bun)
```bash
# Install dependencies
npm install          # or: bun install

# Start development server (port 3000)
npm run dev          # or: bun run dev

# Type check (TypeScript: tsc --noEmit)
npm run typecheck    # or: npm run lint / bun run lint

# Run unit tests (Vitest)
npm run test         # or: bun run test

# Production build (outputs to dist/)
npm run build        # or: bun run build

# Preview built output / clean generated artifacts
npm run preview      # or: npm run clean
```

## Notes

- This application was developed with the assistance of generative AI. Individual environment-specific issues or feature requests may not be addressed; pull requests for bug fixes and improvements are welcome.
- The author assumes no responsibility for any damages or issues resulting from the use of this software.

## License

- **Application Source Code**: MIT License (Copyright (c) 2026 🈂️行, [LICENSE](LICENSE))
- **Exported Font Data**: Copyright belongs to the creator of the glyphs and may be used for commercial or non-commercial purposes (when importing and modifying external fonts, follow the license terms of the original font).

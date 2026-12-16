# Changelog

All notable changes to **Embedded Map Viewer** are documented here.
The format follows Keep a Changelog and the project uses semantic versioning.

## [0.3.0] - 2026-12-16

### Added

- Open a bilingual GitHub Issues draft from the dashboard or command palette. The draft only contains a template and the extension version.
- Select SRAM capacity per view. Explicit capacity settings take priority over automatic detection. Reset them to use linker limits.

### Fixed

- Preserve zero-based Flash and module addresses. Use matching scatter limits when available and identify fallback sources.
- Distinguish reported RO, initialized RW and total ROM. Show compression only with explicit linker evidence.
- Count live RAM execution spans including padding and overlapping RAM code once across the dashboard, build comparisons and status bar.
- Keep EMPTY placeholders and UNINIT slots separate from both firmware and free SRAM. Refresh after linker-script changes.
- Populate the page-size selector and apply the selected size to the page grid.

## [0.2.1] - 2026-12-13

### Changed

- Replace the Marketplace and panel icon with a crisp, line-based chip mark.
- Refine dashboard spacing and panel borders without changing parser behavior.

## [0.2.0] - 2026-12-13

### Added

- Chinese and English dashboard languages with a toolbar switch and VS Code
  language detection, plus localized command labels and quick-start guides.

- Show the most constrained memory region on the overview, including its
  remaining bytes and a direct jump to its detail card. Fixed reservations
  and regions without a known capacity are excluded.

### Changed

- Make Flash and SRAM usage easier to scan, and add keyboard-accessible
  shortcuts to the main dashboard sections.

### Fixed

- Open the selected file when switching between dashboard documents instead of
  keeping the previous build log, linker script, or data file on screen.

## [0.1.0] - 2026-11-30

### Added

- Zero-dependency VS Code extension host (`extension.js`) using only Node.js
  built-ins and the `vscode` API.
- Keil ARMCC / ARMCLANG `armlink` map parsing:
  - `Image component sizes` object, library-member and library tables;
  - six numeric columns with the documented Code / inc. data / RO / RW / ZI /
    Debug mapping (inc. data is never added to Code);
  - `Memory Map of the image` load/execution regions and section records;
  - precise `ramfunc` classification that does not mistake `RW_IRAM1` startup
    code for RAM-executed code;
  - `UNINIT` reserved slots shown as neutral fixed reservations;
  - local/global symbols and source-file records;
  - `Removing Unused input sections` and bottom summary totals.
- GNU LD `Memory Configuration` / linker-script `.ld` and `.sct` parsing.
- Keil `Program Size:` build-log trend extraction and CSV/table fallback.
- UTF-8 first text loading with GBK fallback when replacement characters are
  detected.
- Custom read-only editor (`priority: "option"`) plus explorer and editor title
  context menu entry.
- Whole-chip flash panorama with address ruler, bootloader, Code+RO,
  compressed `.data`, `ramfunc` image, integrity tail, custom partitions,
  free gaps and sibling-map overlays.
- Page / sector grid with per-page fill heat, hover details and click-to-filter.
- SRAM physical bar, execution/load-region water levels and ROM/RAM composition
  bars.
- Squarified treemap, icicle bands and expandable tree list with stable
  eight-slot color palettes, drill-down breadcrumbs, treemap zoom/pan and
  tooltips.
- Horizontal stacked ranking, single-axis Pareto / ranking / build-trend line
  chart with crosshair and wheel/brush zoom.
- Five sortable tables (modules, symbols, sections, removed sections, diff)
  and workspace-wide `.map` comparison.
- Auto-refresh on save / external map changes and automatic previous-build
  baseline diff.
- Source navigation from module, symbol and section tables.
- Status bar live flash/SRAM water levels with 95% warning and partition
  tooltip.
- UTF-8 BOM CSV export through a native save dialog.
- Light/dark/auto themes, 45°/135° color-vision pattern assistance and three
  layout modes.
- Built-in generic Cortex-M4 demo (128 KiB flash / 1 KiB pages / 32 KiB SRAM)
  and public sample maps.
- Pure-PowerShell, ASCII-only VSIX packager with System.Drawing icon
  generation and optional `code --install-extension`.
- Parser regression suite and a stubbed host smoke test (no npm required).

[0.1.0]: https://github.com/joyful-jogo/embedded-map-viewer/releases/tag/v0.1.0

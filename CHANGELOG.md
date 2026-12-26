# Changelog

## [1.0.4] - 2026-12-26

### Added

- Added a redesigned categorized Settings modal with dark theme presets, Google Sans & Inter UI fonts, dedicated Source font options, High Contrast mode, customizable App Icon, Larian tag color selector, and built-in Release History under Updates.
- Added Split Search **Exclude (`≠`)** mode to filter strings that match a source query while missing the target query or symbol.
- Added readable **Note text** / **Text EN** fields in Game Data and linked 770+ BG3 Notes, Story Item letters, and Books directly to their official English localization text.
- Added nested `File → New Project / Open Project` menus in the title bar and automatic loading of the last active project directly into Translate.
- Added global translation progress pill (`xx.xx%`) across Translate, Consistency, Dialogue Nodes, Game Data, and Spells.

### Improved

- Replaced full-file autosave with incremental delta-only saves and added keep-alive tab switching, O(1) incremental stats, inverted glossary indexing, and virtualized Term Glossary with `Tab → Enter` Quick-Add.
- Unified all tabs, modals, dropdowns, tooltips, Cloud Sync / update progress pills, and Windows / macOS installers under the new Polyhedron visual style and `P` icon artwork.
- Upgraded Windows Setup with a 4-stage live progress bar (`Preparing`, `Extracting`, `Copying`, `Finalizing`) and numeric percentage readout.
- Cleaned non-item wiki guide pages from Game Data (`Valuables` and `Other`) and linked 220+ disambiguated titles and missing descriptions across `Notes`, `Story Items`, `Containers`, and `Valuables`.

### Fixed

- Fixed Select + Copy inserting stray line breaks around underlined glossary terms by rendering hover capsules in a portal.
- Fixed auto-grow translation textareas clipping to one line on re-render in Dialogue Nodes and other tabs.
- Fixed viewport-edge clipping on tooltips and removed legacy unused pages and CSS rules.

## [1.0.3] - 2026-12-04

### Added

- Added Tutorials and Inspiration to Game Data, added Beards to Character Creation, and expanded Alchemy references with category translations, recipe associations, and icons.
- Added Add/Edit source associations for quest objectives, including multiple description variants.
- Added global workspace notes in the title bar and Drive sync through the separate `polyhedron-notes.json` file.
- Added configurable translation row controls across Translate, Dialogue Nodes, and Game Data.
- Added unordered word matching, warning subfilters, English-overlap highlighting, and a confirmed Remove action for reviewed warnings.

### Improved

- Made translation history more compact and kept Larian tags colored in its source and change values.
- Improved status and change tracking for notes during Drive synchronization.

## [1.0.2] - 2026-11-25

### Added

- Added Quick Search from selected text, with exact, starts-with, ends-with, and content ID search options.
- Added Game Data source association, folder management, and context-menu editing and deletion.
- Added Term Glossary occurrence counts and one-click navigation to matching translations.

## [1.0.1] - 2026-11-05

### Added

- Expanded Game Data with structured references for quests, books, items, characters, locations, and character creation.
- Added translation lookup, status summaries, and a persistent title-translation display option across Game Data.
- Added dialogue-node status summaries, app-wide undo and redo, and additional translation filters and copy formats.
- Added quote-style checks, workspace sync confirmations, and updated Gemini model defaults with saved-setting migration.

### Improved

- Reorganized Game Data into a side-by-side translation layout with clearer category, hierarchy, and item groupings.
- Improved navigation controls, floating bar animations, scrolling behavior, and toolbar consistency.
- Refined translation controls, status indicators, and spell category headings.

### Fixed

- Fixed missing Game Data matches caused by trailing whitespace or longer localization strings, and hid descriptions without a matching localized entry.
- Fixed duplicate text in spell description editors and missing generated indexes during development startup.
- Fixed floating navigation bar visibility and spacing behavior, plus window maximization triggered by double-clicking title-bar controls.

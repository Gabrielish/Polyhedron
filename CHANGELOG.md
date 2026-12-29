# Changelog

## [1.0.5] - 2026-12-29

### Added

- **Spells Overhaul & Official BG3 Patch 8 Catalog**: Replaced scraped wiki spells with 4,350 verified entries extracted directly from BG3 Patch 8 game files (505 Spells, 749 Actions, 211 Bonus Actions, 52 Rituals, 2,020 Conditions, and 813 Monster abilities) with exact XML UID linking, side-by-side Game Data–style editors, parent-icon fallback for sub-spells, and an on-demand localized BG3 in-game tooltip preview modal.
- **Project History & GitHub-Style String Diffs**: Added a title-bar **Project History** drawer and redesigned per-entry **String History** with word-level red/green diffs, date filters (Today, Yesterday, Last 7 days, Last 30 days, All time), search with seasonal frost styling, colored Larian tags, review status indicators, and instant jump to Translate even when Content IDs are hidden.
- **Multi-AI Provider Support**: Added Settings support for multiple AI providers (Gemini, OpenAI, Anthropic, Groq, Mistral, OpenRouter) alongside separate machine-translation cards (DeepL, Google Translate) and remembered Ask AI variant count (defaults to 1).
- **Floating Item Pagination**: Added depth-first floating bottom-right pagination capsules to **Dialogue Nodes**, **Game Data** (including subquests, sublocations, and objectives), and **Spells**, matching the Translate page capsule.
- **Multi-Language Diacritics**: Expanded the Romanian diacritics toolbar into a dynamic multi-language diacritics helper supporting 20+ Latin-script languages with case toggling (`aa`/`AA`) and direct insertion into focused inputs.
- **Has Note Special Filter**: Added a **Has Note** option under Special Filters in Translate to quickly locate all entries with attached notes.
- **Built-in Feedback & Google Drive Profile Sync**: Added in-app feedback submission in Settings and automatic Google Drive display name/avatar sync with a privacy toggle (`Hide name and email`) across Settings and Cloud Sync.

### Improved

- **Unified Dialogue Nodes Header & Act Tabs**: Replaced the dual search bars in Dialogue Nodes with a single smart search bar (searching both dialogue names and source/translation text) and a category strip for `Act 1`, `Act 1B`, `Act 2`, `Act 2B`, `Act 3`, `Act 3B`, `Camp`, `Companions`, `Generics`, `Tutorial`, and `Global`—eliminating redundant root folders in the tree and matching Game Data and Spells sidebar widths and padding.
- **Floating Selection Dock**: Replaced the extra batch-action toolbar row with a slide-in floating bottom-left selection capsule aligned with the pagination capsule, featuring 6 ordered copy formats (`IDs`, `Source`, `Translation`, `Source + IDs`, `Source + Translation`, `Source + Translation + IDs`), status changes, batch AI/DeepL/Google translate, and page-scoped Select All.
- **Redesigned AI, Similarity & Batch Modals**: Brought Ask AI, Similar Examples, and batch translation modals in line with the clean monochrome Antigravity design, improved similarity lookup performance, removed redundant Cancel buttons, and refined singular/plural messaging.
- **Streamlined Glossary**: Renamed to **Glossary**, removed the unused Creature Guide (and 114 bundled portraits), simplified the header to Search + Sort (`Newest`, `Oldest`, `A–Z`, `Z–A`, `Most used`), added inline row editing (pencil or double-click) and Delete Undo toast, and kept `Tab → Enter` Quick-Add.
- **Global Light Mode & Tooltip Polish**: Audited and fixed Light Mode hover/active contrast across dropdowns, lists, glossary pills, and collapse buttons; hid tooltips immediately on click; unified Saved button tooltips across all tabs.

### Fixed

- Fixed double-rendered placeholder text and invisible caret in Light Mode inside syntax-highlighted translation textareas.
- Fixed Glossary search freeze caused by a background count refresh loop.
- Fixed `#translation-status-tabs` occasionally failing to mount after hot reloads or route transitions.
- Fixed navbar and title-bar icon focus outlines lingering after opening and closing modals or tabs.
- Fixed legacy `?spell=` Game Data entries duplicating the dedicated Spells tab.
- Fixed Project History missing recent edits from sessions saved via incremental updates.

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

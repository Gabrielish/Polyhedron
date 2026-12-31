# Changelog

## [1.0.6] - 2026-12-31

### Added

- **Glossary-Aware AI Translation**: Automatically matches only the Glossary terms present in each string or batch group and injects them into `{GLOSSARY}` for Ask AI and Batch Translate (zero extra tokens when no terms match), paired with an upgraded BG3 default prompt.
- **Translate Cross-Link Pills & Context Tags Toggle**: Added clickable context pills on every row in **Translate** for **Dialogue Nodes** (merged speaker + jump), **Spells** (category + jump straight to Translation, Variations, or Conditions), and **Game Data** (category + direct jump), plus a **Context tags** toolbar toggle that hides both row tags and the `All speakers` dropdown.
- **11 Curated Theme Presets & Editor Width Modes**: Added Dark & Light presets (*Legacy Dark*, *Catppuccin*, *Everforest*, *Gruvbox Material*, *Nord*, *One Dark Pro*, *Tokyo Night*, *Solarized Dark*, *Catppuccin Latte*, *Nord Light*, *Solarized Light*), favorite accents, and configurable editor width (*Narrow*, *Medium*, *Wide*, *Fill*).

### Improved

- **Faster Performance & Instant Navigation**: Added background pre-warming across all 5 tabs after opening a project, progressive node rendering for large dialogue trees (eliminating `Camp` → `Global` switching lag), and faster search & UI responsiveness.
- **Redesigned Spells, Consistency, To-Do List, AI Metrics, Quick Search & 1:1 Skeletons**:
  - **Spells**: Refreshed layout with Variations & Conditions pill capsules in the sidebar, cleaner variation/condition cards, and unified search/status filters.
  - **Consistency**: Overhauled with smart issue detection (*Tag mismatch*, *Too long*, *Too short*, *Sentence count*), inline editing, pagination (25/50/100), dismiss/restore warnings, and colored Larian tags.
  - **To-Do List & AI Metrics**: Turned global title-bar Notes into a full To-Do List with checkboxes and filters, kept per-entry Notes compact, and expanded Metrics to track runs & models across all AI providers and manual edits.
  - **Quick Search & 1:1 Loading Skeletons**: Cleaner Quick Search with colored tags, `[number]` placeholders, synced highlight mode (*Underline / Select / Off*), seasonal frost, and direct *Open in Translate*; rebuilt 1:1 loading skeletons for all 5 pages.
- **UI Consistency Across Dark & Light Mode**: Standardized search bars, `All / Untranslated / Translated` + `All statuses` filters, modal header capsules, `[number]` placeholder accents, borderless Source boxes, monochrome controls, and automatic redirect to Translate when no project is open.

### Fixed

- Fixed floating navigation dock hide/show slide animation, startup flicker on the Translate `Filters` button, double-text scroll ghosting in `PromptEditor`, double-click window maximize inside modals, `Items` double-counting (`6,686` → `5,022`), batch warning button alignment, and Light Mode loading card shadow.
- Fixed missing BG3 Patch 5–7 dialogues (**111 dialogues**, **8,961 nodes** including Epilogue & companion scenes) and empty ghost dialogue headers.
- Fixed dead/unlinked entries across all 12 Game Data categories (**0 dead entries**, 99 dead `* COMPLETION` quest objectives removed, 284 NPCs / 160+ Books / 148 Tutorials / 76+ Quest entries linked, 200+ missing in-game items surfaced, legacy manual edit modals removed).
- Expanded **Hide developer notes** to filter 5 additional internal BG3 categories (VO/SFX tags, internal underscore IDs, Debug Book strings, and placeholders).

## [1.0.5] - 2026-12-29

### Performance & Packaging

- Trimmed `app.asar` from **170 MB to 64 MB** (WOFF2 fonts, pruned dev dependencies and non-runtime assets, removed dual-Electron setup UI and unused Creature Guide portraits).
- Faster **Similar Examples** and **Ask AI** lookups, faster macOS zip packaging, leaner Windows installers, and removed a Glossary count loop that stalled search.

### Added

- **Divinity: Original Sin 1 & 2 Profiles & Binary `.loca` Support**: Added full game profiles for DOS1 and DOS2 across project setup, workspace filtering, and localization injection; added direct import/export of binary `.loca` files alongside `.xml` and automatic `modsettings.lsx` activation on mod inject.
- **Light Mode & Theme Sync**: Added full Light Mode with curated color presets, custom light background/text colors, automatic light/dark theme syncing for embedded Wiki & dialogue graphs, and optional seasonal frost touches.
- **BG3 Patch 8 Spells & Game Data**: Rebuilt Spells from BG3 Patch 8 files (**4,350** verified Spells, Actions, Bonus Actions, Rituals, Conditions, and Monster abilities) with an on-demand XML-localized BG3 tooltip preview, plus new **Mechanics**, **Interface**, and **Photo Mode** Game Data categories.
- **Project History & String History**: GitHub-style word diffs in the title bar and per row, with date filters, search, Larian tag colors, status indicators, and direct jump to Translate.
- **Multi-AI & Multi-Cloud Sync**: Added **OpenAI**, **Anthropic**, **Groq**, **Mistral**, and **OpenRouter** alongside Gemini, plus **Local Folder**, **WebDAV**, and **GitHub** cloud sync providers.
- **Floating Item Pagination**: Depth-first bottom-right item pagination across **Dialogue Nodes**, **Game Data**, and **Spells**.
- **Diacritics, Filters, Profile & Feedback**: Expanded diacritics to 20+ Latin-script languages (`aa`/`AA` toggle), added **Has Note** special filter, in-app **Feedback**, and custom/Google Drive synced profile with `Hide name and email`.

### Improved

- **Unified Editor Layout**: Aligned Spells, Dialogue Nodes, and Game Data sidebars and side-by-side `EN | Target` editors; merged Dialogue Nodes into one search bar with `Act 1`–`3B`, `Camp`, `Companions`, `Generics`, `Tutorial`, and `Global` tabs.
- **Floating Selection Dock**: Replaced the extra Translate toolbar row with a slide-in floating capsule (6 copy formats, status updates, batch translate, page-scoped Select All).
- **Glossary & Modals**: Inline editing, Sort menu, Delete Undo toast, cleaner Antigravity modals with persisted 1-variant default, and full **Light Mode** polish.

### Fixed

- Fixed binary `.loca` header/text offset parsing and empty-string entries.
- Fixed Light Mode double placeholders and caret visibility in syntax-highlighted textareas.
- Fixed tooltips lingering after clicks, lingering navbar focus outlines, duplicate `?spell=` Game Data views, `#translation-status-tabs` mounting, and missing incremental edits in Project History.

## [1.0.4] - 2026-12-26

### Added

- **Complete UI Overhaul & New Branding**: Rebuilt every screen, modal, dropdown, tooltip, and installer around the new dark interface and Polyhedron "P" logo.
- **Categorized Settings & Customization**: New categorized Settings modal with dark themes, Google Sans & Inter fonts, dedicated Source font options, High Contrast mode, customizable App Icon, Larian tag colors, and built-in Release History.
- **Split Search & Exclude (`≠`) Mode**: Search source and translation together and exclude matching targets to spot missing punctuation, symbols, or wording mismatches in one pass.
- **770+ Notes & Story Items Linked**: Linked readable note and letter text for 770+ BG3 Notes, Story Items, and Books directly to official English localization strings.
- **Project Menu & Global Progress**: Auto-opens your last active project into Translate, adds nested `File → New / Open Project` menus, and shows live translation progress (`xx.xx%`) across every tab.

### Improved

- **Instant Saves & Faster Navigation**: Incremental autosaving, instant tab switching that preserves scroll position, smooth large-glossary scrolling with `Tab → Enter` Quick-Add, and faster search across 230k+ strings.
- **Upgraded Quick Search**: Faster right-click Quick Search with match options (`Exact`, `Starts with`, `Ends with`, `Content IDs`) and one-click copy.
- **Game Data Cleanup**: Resolved 220+ disambiguated titles and missing descriptions across Notes, Story Items, Containers, and Valuables, and removed non-item wiki guide pages.
- **Cloud Sync, Updates & What's New**: Live progress pills for Google Drive sync and app updates, redesigned What's New dialog, and built-in Release History.

### Fixed

- Fixed Select + Copy inserting stray line breaks around underlined glossary terms.
- Fixed auto-grow translation textareas clipping to one line in Dialogue Nodes and other tabs.
- Fixed viewport-edge clipping on tooltips.

## [1.0.3] - 2026-12-04

### Added

- **Smarter Search & Warning Filters**: Added unordered word matching, cycling Starts/Ends with search, and focused filters for English overlap, tag mismatches, and capitalization, with confirmed dismissal for reviewed warnings.
- **Customizable Row Controls**: Drag to reorder or hide row action buttons from Settings across Translate, Dialogue Nodes, and Game Data, plus **Reveal in Translate**.
- **Workspace & Entry Notes**: Attach notes to entries or keep global workspace notes from the title bar, synced automatically with Google Drive.
- **Expanded Game Data & Alchemy**: Added **Tutorials**, **Inspiration**, and **Beards**, expanded **Alchemy** with category translations, linked recipes, and icons, and added editable quest objective associations with alternate journal descriptions.

### Improved

- **Cleaner Change History**: Compact before-and-after diff view with readable formatting and colored Larian tags.
- **Drive Sync & Polish**: Synced custom Game Data overrides and note states to Google Drive, and refined Settings and update flows.

## [1.0.2] - 2026-11-25

### Added

- **Quick Search**: Right-click selected text anywhere to search source and translation entries with Exact, Starts/Ends with, Match Case, Whole Word, and Content IDs.
- **Book Text & Item Effects**: Expanded Game Data with full book text, item effect translations, and localized item descriptions.
- **Game Data Folders & Editing**: Link existing source strings to catalog entries, create subfolders, and edit or remove items from the context menu with confirmation.
- **Glossary Counts & Direct Jump**: View live occurrence counts per glossary term and jump directly to matching strings in Translate.
- **What's New Dialog**: Shows highlights after updating and can be reopened from Settings.

### Improved

- Smoother background Quick Search on large projects and improved update handling.

## [1.0.1] - 2026-11-05

### Added

- **Expanded Game Data Catalog**: Added structured references for Quests, Books, Items, NPCs, Locations, and Character Creation with side-by-side translation.
- **Game Data Status & Translated Titles**: Added translation lookup, live status summaries, and a persistent option to show translated titles in Game Data lists.
- **Global Undo/Redo & Dialogue Stats**: Added app-wide undo/redo, dialogue-node status summaries, extra translation filters, and additional clipboard copy formats.
- **Quality Checks & Gemini Defaults**: Added quote-style checks, workspace sync confirmations, self-closing Larian tag support, and updated Gemini model defaults.

### Improved

- **Navigation & Toolbar Polish**: Smoother floating navigation bar animations, cleaner scroll endings, consistent toolbars, and clearer spell category headings.

### Fixed

- Fixed missed Game Data matches caused by trailing whitespace or longer strings, and hid descriptions without a matching localized entry.
- Fixed duplicate text in spell description editors, floating navigation bar visibility, and title-bar double-click maximize.

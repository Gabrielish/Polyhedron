# Polyhedron

**Windows · macOS**

Polyhedron brings translation editing, search, context, review, and packaging into one fast desktop workspace for **Baldur’s Gate 3, Divinity: Original Sin, and Divinity: Original Sin 2**. Built to handle 230,000+ localization strings smoothly so you spend less time wrangling files and more time translating.

**This is a translation tool, not a finished language pack.**

[Website & downloads](https://gabrielish.github.io/Polyhedron/) · [GitHub Releases](https://github.com/Gabrielish/Polyhedron/releases) · [Report an issue](https://github.com/Gabrielish/Polyhedron/issues) · [Discord](https://discord.gg/ZkQjpPmjZ)

## What you can do

- **Translate & review effortlessly** – side-by-side or stacked layouts, gender variants, review statuses, one-click Larian tag helpers, customizable row controls, floating selection bar (with 6 copy formats), global undo/redo, and instant autosave.
- **Search & catch issues fast** – diacritic-insensitive search across 20+ languages, Split Search & Exclude (≠) mode, find & replace, right-click **Quick Search** from anywhere, speaker/status/note filters, developer-note hiding, and automated warning checks (tag mismatches, capitalization, quote style, and untranslated English residue).
- **Keep wording consistent** – overhauled **Consistency** tab with automatic issue detection, inline custom unification, and pagination, paired with a live **Glossary** showing term counts and one-click jumps to Translate.
- **Translate with full BG3 context** – dedicated **Dialogue Nodes** (Acts 1–3B, Camp, Companions, Epilogue, speaker badges, flags & embedded interactive graphs), **Game Data** across 12 categories (Quests, Locations, Books & 770+ readable Notes, Items, Alchemy, NPCs, Character Creation, Tutorials, Inspiration, Mechanics, Interface, Photo Mode + embedded BG3 Wiki), and **Spells** (4,350 verified Patch 8 spells, actions, rituals, conditions & localized in-game tooltip preview) – all connected via direct cross-link pills from Translate.
- **Track every change & task** – GitHub-style **Project History** with word-level diffs, date/type filters, revert, and jump-to-row, plus per-entry notes, a global **To-Do List**, and AI & manual translation metrics.
- **Use optional AI & translation providers** – Google Translate, DeepL, Gemini, OpenAI, Anthropic (Claude), Groq, Mistral, or OpenRouter for single strings or batches, with custom prompts, **Glossary-aware `{GLOSSARY}` injection**, and Similar Translation examples.
- **Native file workflows** – direct `.loca` and `.xml` editing and export, plus BG3 `.pak` and `.zip` packaging, extraction, merging, and localization injection.
- **Sync & back up** – multi-cloud sync via **Google Drive, Local Folder, WebDAV, or GitHub** (syncing translations, glossary, notes, and custom Game Data edits), plus portable `.pws` workspaces.
- **Make it yours** – full **Dark & Light Mode**, **11 curated theme presets** (Catppuccin, Nord, Tokyo Night, Gruvbox, Everforest, Solarized, One Dark Pro, and more), favorite accents, custom UI & source fonts, Narrow–Fill editor widths, High Contrast, and custom app icons.
- **Built for speed** – fast-path session loading, background pre-warming, virtualized lists, and instant tab switching even on massive full-game localization projects.

**Game support:** BG3 supports direct `.loca`, `.xml`, `.pak`, and `.zip` workflows alongside dedicated reference tools (Dialogue Nodes, Game Data, Spells). Divinity: Original Sin 1 & 2 profiles support `.loca` and `.xml` editing and export.

**Online translation is optional** and requires your own credentials where applicable. Provider charges are separate; always review generated text before using it in-game.

## Get started

1. Download the appropriate version from the [official website](https://gabrielish.github.io/Polyhedron/#download) or [GitHub Releases](https://github.com/Gabrielish/Polyhedron/releases). On Windows, run the installer (or extract the portable ZIP). On macOS, open the DMG and drag **Polyhedron.app** into **Applications**.
2. Launch Polyhedron, open **File → New Project**, choose your game and language pair, and select your localization file (`.loca`, `.xml`, `.pak`, or `.zip`).
3. Start translating – your last project reopens automatically on launch. To restore an existing `.pws` workspace or set up cloud sync, open **Settings**.

**Before BG3 injection:** close the game and keep your own project and game-file backups. Injection modifies the game’s localization files; updates or file verification may restore the originals.

**Workspace import replaces your current workspace; it does not merge it.** Local editing requires no account. Cloud synchronization and online translation providers require an internet connection.

## Support & feedback

**Polyhedron is free to use. Donations are optional.** If it helps your project, you can support its development and maintenance:

- [Revolut](https://revolut.me/gabrielish) · [Patreon](https://www.patreon.com/cw/Gabrielish) · [Ko-fi](https://ko-fi.com/gabrielish)

Ideas, questions, or bugs? Join [Discord](https://discord.gg/ZkQjpPmjZ), message **gabrielish**, report an issue on [GitHub](https://github.com/Gabrielish/Polyhedron/issues), or send feedback directly from **Settings**.

## Development

Requires Node.js and pnpm. Run from the repository root:

```sh
pnpm install
pnpm dev
```

Check and build:

```sh
pnpm typecheck
pnpm lint
pnpm build:win
pnpm build:mac
pnpm pwa:build
```

Built with Electron, React, TypeScript and SQLite.

## Project layout

- `src/` — desktop application
- `pwa/` — website
- `config/` — build configuration
- `resources/` — artwork, migrations, references and tools
- `scripts/` — build and maintenance utilities
- `tests/` — regression checks and fixtures
- `docs/` — documentation and presentation assets

See [Project structure](docs/PROJECT_STRUCTURE.md), [Changelog](docs/CHANGELOG.md) and [Security](SECURITY.md) for details.

## Your data

Projects, settings and imported suggestion files stay in your local application-data directory. Suggestion XML files are not committed, bundled or synced through Drive. Keep workspace backups, and never commit account tokens, API keys or personal databases.

## Credits & acknowledgments
Kaironn2 – Icosa: BG3 Translation Tool

Polyhedron started by adapting parts of Icosa, created by Kaironn2. Credit for that original foundation belongs to them. My contribution has been to rework the interface, refine the workflows, and extend the application. Thank you for the groundwork that made Polyhedron possible – please visit and support the original tool as well.

Norbyte – LSLib and Larian file-format tools.

BG3 Wiki contributors – game references, descriptions, and imagery.

Larian Studios – the games that bring these projects to life.

Translators, testers & the modding community – feedback, testing, and ideas.

Polyhedron is an independent community project. These credits do not imply endorsement by the original creators or Larian Studios.

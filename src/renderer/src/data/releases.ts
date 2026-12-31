export type ReleaseChangeTag = 'New' | 'Improved' | 'Fixed'

export type ReleaseIconName =
  | 'search'
  | 'sliders'
  | 'swords'
  | 'notes'
  | 'history'
  | 'flask'
  | 'book'
  | 'sparkles'
  | 'layers'
  | 'wrench'

export interface ReleaseHighlight {
  icon: ReleaseIconName
  tag: ReleaseChangeTag
  title: string
  description: string
}

export interface ReleaseNote {
  version: string
  date: string
  headline: string
  highlights: ReleaseHighlight[]
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '1.0.6',
    date: 'Dec 31, 2026',
    headline:
      'Glossary-aware AI prompts, Translate cross-link pills, 11 theme presets, redesigned Spells, Consistency, To-Do List, Quick Search & skeletons, faster performance, and BG3 data fixes.',
    highlights: [
      {
        icon: 'sparkles',
        tag: 'New',
        title: 'Glossary-Aware AI Translation',
        description:
          'Automatically injects only the Glossary terms found in each string or batch into {GLOSSARY} for Ask AI and Batch Translate, with an upgraded BG3 default prompt.'
      },
      {
        icon: 'swords',
        tag: 'New',
        title: 'Translate Cross-Link Pills & Context Toggle',
        description:
          'Jump straight from any Translate row to Dialogue Nodes, Spells (including Variations & Conditions), or Game Data — with a toolbar toggle to hide tags and the speaker filter.'
      },
      {
        icon: 'sliders',
        tag: 'New',
        title: '11 Theme Presets & Editor Width Modes',
        description:
          'Added Dark & Light presets (Catppuccin, Nord, Tokyo Night, Gruvbox, Everforest, Solarized, One Dark Pro, Legacy Dark), favorite accents, and Narrow–Fill editor widths.'
      },
      {
        icon: 'search',
        tag: 'Improved',
        title: 'Redesigned Spells, Consistency, Quick Search & More',
        description:
          'Refreshed Spells (Variations & Conditions capsules, cleaner cards), overhauled Consistency (issue detection, inline editing, pagination), turned Notes into a To-Do List, expanded AI & Manual Metrics, redesigned Quick Search, and built 1:1 loading skeletons.'
      },
      {
        icon: 'layers',
        tag: 'Improved',
        title: 'Faster Performance & Instant Navigation',
        description:
          'Background pre-warming across all 5 tabs after opening a project, progressive rendering for large dialogue trees (eliminating Camp → Global lag), and snappier overall responsiveness.'
      },
      {
        icon: 'notes',
        tag: 'Improved',
        title: 'UI Consistency Across Dark & Light Mode',
        description:
          'Standardized search bars, status filters, modal header capsules, [number] placeholder accents, borderless Source cards, monochrome buttons, and automatic redirects when no project is open.'
      },
      {
        icon: 'wrench',
        tag: 'Fixed',
        title: 'Animations, Flicker & Quality Fixes',
        description:
          'Fixed floating dock animation, Translate Filters startup flicker, PromptEditor scroll ghosting, modal double-click maximize, Items double-counting, and batch warning button alignment.'
      },
      {
        icon: 'book',
        tag: 'Fixed',
        title: 'BG3 Dialogues, Game Data & Developer Notes',
        description:
          'Restored 111 missing Patch 5–7 dialogues (Epilogue & companion scenes), cleared dead Game Data entries and quest objectives with full XML links, and expanded "Hide developer notes" filtering.'
      }
    ]
  },
  {
    version: '1.0.5',
    date: 'Dec 29, 2026',
    headline:
      'Direct .loca support, a 60% smaller & faster app, Light Mode, Multi-AI & Multi-Cloud Sync, Project History, and redesigned Spells & Dialogue Nodes.',
    highlights: [
      {
        icon: 'layers',
        tag: 'New',
        title: 'Direct .loca & Divinity 1–2 support',
        description:
          'Open, edit, and export .loca files directly alongside XML, with full game profiles and automatic mod activation for BG3 and Divinity 1 & 2.'
      },
      {
        icon: 'swords',
        tag: 'New',
        title: 'BG3 Patch 8 Spells & Preview',
        description:
          '4,350 verified spells, actions, rituals, and conditions from Patch 8 files, plus a localized in-game tooltip preview.'
      },
      {
        icon: 'book',
        tag: 'New',
        title: 'New Game Data categories',
        description:
          "Added Mechanics, Interface, and Photo Mode to Game Data, extracted directly from official Baldur's Gate 3 files."
      },
      {
        icon: 'history',
        tag: 'New',
        title: 'Project & String History',
        description:
          'Inspect recent edits with GitHub-style word diffs, date filters, search, and one-click jump back to Translate.'
      },
      {
        icon: 'sparkles',
        tag: 'New',
        title: 'Multiple AI providers',
        description:
          'Use Gemini, OpenAI, Anthropic, Groq, Mistral, or OpenRouter in Settings, with faster Ask AI and Similar Examples.'
      },
      {
        icon: 'sliders',
        tag: 'New',
        title: 'Multi-Cloud Sync & Profile',
        description:
          'Sync projects via Google Drive, Local Folder, WebDAV, or GitHub, with automatic Drive profile sync and privacy hiding.'
      },
      {
        icon: 'notes',
        tag: 'New',
        title: 'Light Mode & theme sync',
        description:
          'Full Light Mode with curated color presets and automatic light/dark syncing for embedded Wiki and dialogue graphs.'
      },
      {
        icon: 'flask',
        tag: 'New',
        title: 'In-app Feedback & Seasonal touches',
        description:
          'Send bug reports or feature ideas straight from Settings, plus subtle winter frost touches on search bars and docks.'
      },
      {
        icon: 'search',
        tag: 'Improved',
        title: 'Unified Dialogue Nodes & pagination',
        description:
          'One smart search bar with separate Act 1–3B and Global tabs, plus floating pagination across Dialogue Nodes, Game Data, and Spells.'
      },
      {
        icon: 'wrench',
        tag: 'Improved',
        title: 'Floating Selection Dock',
        description:
          'Replaced the extra selection row in Translate with a slide-in floating bar, 6 copy formats, and page-scoped Select All.'
      },
      {
        icon: 'book',
        tag: 'Improved',
        title: 'Glossary, diacritics & Has Note',
        description:
          'Inline Glossary editing with Sort and Delete Undo, diacritics for 20+ languages, and a new Has Note special filter.'
      },
      {
        icon: 'layers',
        tag: 'Improved',
        title: '60% smaller & faster app',
        description:
          'Significantly smaller downloads and installers, quicker startup, and noticeably faster search across large projects.'
      }
    ]
  },
  {
    version: '1.0.4',
    date: 'Dec 26, 2026',
    headline:
      'Complete interface & Settings overhaul, new Polyhedron branding, Split Exclude search, instant saves, and full Game Data note links.',
    highlights: [
      {
        icon: 'sparkles',
        tag: 'New',
        title: 'Complete UI overhaul & new branding',
        description:
          'Rebuilt every screen, dialog, dropdown, tooltip, and installer around a sleek dark design and the new Polyhedron "P" logo.'
      },
      {
        icon: 'sliders',
        tag: 'New',
        title: 'Categorized Settings & customization',
        description:
          'New categorized Settings modal with dark themes, Google Sans & Inter fonts, High Contrast, Larian tag colors, and custom App Icons.'
      },
      {
        icon: 'search',
        tag: 'New',
        title: 'Split Search & Exclude (≠) mode',
        description:
          'Search source and translation together, and use Exclude mode to catch missing punctuation, symbols, or wording mismatches in one pass.'
      },
      {
        icon: 'book',
        tag: 'New',
        title: '770+ Notes & Story Items linked',
        description:
          'Linked readable note and letter text for 770+ BG3 Notes and Story Items, fixed 220+ titles and descriptions, and cleaned wiki clutter.'
      },
      {
        icon: 'layers',
        tag: 'Improved',
        title: 'Instant saves & faster navigation',
        description:
          'Autosaving is now virtually instant, switching tabs keeps your exact position, and search runs much faster across 230k+ strings.'
      },
      {
        icon: 'notes',
        tag: 'Improved',
        title: 'Faster Glossary & Quick Search',
        description:
          'Added Tab → Enter Quick-Add for large glossaries, clean copy around glossary terms, and an upgraded right-click Quick Search.'
      },
      {
        icon: 'history',
        tag: 'Improved',
        title: 'Project menu & global progress',
        description:
          'Automatically opens your last project straight into Translate, adds File → Open Project menus, and shows live progress on every tab.'
      },
      {
        icon: 'wrench',
        tag: 'Improved',
        title: "Cloud Sync, updates & What's New",
        description:
          'Added live progress pills for Drive sync and app updates, redesigned What\'s New, and built-in Release History.'
      }
    ]
  },
  {
    version: '1.0.3',
    date: 'Dec 4, 2026',
    headline:
      'Sharper search & warning checks, customizable row controls, workspace notes, and expanded Game Data.',
    highlights: [
      {
        icon: 'search',
        tag: 'New',
        title: 'Smarter search & warning filters',
        description:
          'Added unordered word matching, Starts/Ends with search, and focused filters for English overlap, tag mismatches, and capitalization.'
      },
      {
        icon: 'sliders',
        tag: 'New',
        title: 'Customizable row controls',
        description:
          'Drag to reorder or hide row buttons from Settings across Translate, Dialogue Nodes, and Game Data, plus Reveal in Translate.'
      },
      {
        icon: 'notes',
        tag: 'New',
        title: 'Workspace & entry notes',
        description:
          'Attach notes to individual strings or keep global workspace notes in the title bar, synced automatically with Google Drive.'
      },
      {
        icon: 'swords',
        tag: 'New',
        title: 'Tutorials, Inspiration & Beards',
        description:
          'Added Tutorials, Inspiration, and Beards to Game Data, plus automatic Google Drive sync for custom Game Data edits.'
      },
      {
        icon: 'flask',
        tag: 'New',
        title: 'Rich Alchemy references',
        description:
          'Browse ingredients and extracts with category translations, linked recipes, and matching in-game icons.'
      },
      {
        icon: 'book',
        tag: 'Improved',
        title: 'Quest objectives & variants',
        description:
          'Edit source associations directly on quest objectives and support multiple journal description variants per objective.'
      },
      {
        icon: 'history',
        tag: 'Improved',
        title: 'Cleaner change history',
        description:
          'More compact before-and-after revision view with cleaner formatting and preserved colored Larian tags.'
      },
      {
        icon: 'wrench',
        tag: 'Improved',
        title: 'Warning review & update polish',
        description:
          'Added confirmed dismissal for reviewed warnings, English-overlap highlights, and smoother Settings and update flows.'
      }
    ]
  },
  {
    version: '1.0.2',
    date: 'Nov 25, 2026',
    headline:
      'Quick Search from anywhere, book & item effect links, Game Data folders, and glossary counts.',
    highlights: [
      {
        icon: 'search',
        tag: 'New',
        title: 'Quick Search from anywhere',
        description:
          'Select text anywhere and right-click to search matching source and translation entries with Exact, Starts/Ends with, and content IDs.'
      },
      {
        icon: 'book',
        tag: 'New',
        title: 'Book text & item effects',
        description:
          'Added full book text, item effect translations, and localized item descriptions directly inside Game Data.'
      },
      {
        icon: 'swords',
        tag: 'New',
        title: 'Game Data folders & editing',
        description:
          'Link existing source strings to catalog entries, organize items into subfolders, and edit or delete entries from the context menu.'
      },
      {
        icon: 'layers',
        tag: 'New',
        title: 'Glossary counts & direct jump',
        description:
          'See how many times each glossary term appears in your project and jump straight to its matching lines in Translate.'
      },
      {
        icon: 'sparkles',
        tag: 'New',
        title: "What's New dialog",
        description:
          'Added a release highlights modal that appears after updating and can be reopened anytime from Settings.'
      },
      {
        icon: 'wrench',
        tag: 'Improved',
        title: 'Faster search & update polish',
        description:
          'Smoother background Quick Search on large localization files and improved update handling.'
      }
    ]
  },
  {
    version: '1.0.1',
    date: 'Nov 5, 2026',
    headline:
      'Expanded Game Data catalog, side-by-side editing, global undo/redo, and translation quality checks.',
    highlights: [
      {
        icon: 'layers',
        tag: 'New',
        title: 'Expanded Game Data catalog',
        description:
          'Added structured references for Quests, Books, Items, NPCs, Locations, and Character Creation with side-by-side translation.'
      },
      {
        icon: 'book',
        tag: 'New',
        title: 'Game Data status & translated titles',
        description:
          'Added live status summaries, translation lookup, and a persistent option to show translated titles in Game Data lists.'
      },
      {
        icon: 'history',
        tag: 'New',
        title: 'Global undo/redo & dialogue stats',
        description:
          'Added app-wide undo/redo, dialogue-node status summaries, extra translation filters, and new clipboard copy formats.'
      },
      {
        icon: 'sparkles',
        tag: 'New',
        title: 'Quality checks & Gemini defaults',
        description:
          'Added quote-style checks, workspace sync confirmations, self-closing Larian tag support, and updated Gemini model defaults.'
      },
      {
        icon: 'sliders',
        tag: 'Improved',
        title: 'Navigation & toolbar polish',
        description:
          'Smoother floating bar animations, cleaner scroll alignment, consistent toolbars, and clearer spell category headings.'
      },
      {
        icon: 'wrench',
        tag: 'Fixed',
        title: 'Matching & editor fixes',
        description:
          'Fixed missed Game Data matches on padded or longer strings, duplicate spell editor text, and title-bar double-click maximize.'
      }
    ]
  }
]

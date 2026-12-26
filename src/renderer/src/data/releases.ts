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
    version: '1.0.4',
    date: 'Dec 26, 2026',
    headline: 'A redesigned interface, instant delta saves, split Exclude search, and full Game Data note links.',
    highlights: [
      {
        icon: 'sparkles',
        tag: 'New',
        title: 'Redesigned interface & Settings',
        description:
          'New categorized Settings modal with dark color themes, Google Sans & Inter fonts, live App Icon customization, Larian tag colors, and unified pop-ups, tooltips, and installers.'
      },
      {
        icon: 'search',
        tag: 'New',
        title: 'Split search & Exclude mode',
        description:
          'Search source and translation together with an Exclude (≠) mode to spot missing punctuation, symbols, or wording mismatches in one pass.'
      },
      {
        icon: 'book',
        tag: 'New',
        title: 'Notes, Story Items & Valuables links',
        description:
          'Linked readable note text for 770+ BG3 Notes and Story Item letters, resolved 220+ disambiguated titles and descriptions, and cleaned non-item wiki entries.'
      },
      {
        icon: 'layers',
        tag: 'Improved',
        title: 'Instant saves & faster workflow',
        description:
          'Delta-only autosave, instant keep-alive tab switching, virtualized Term Glossary with Tab → Enter Quick-Add, and faster search across 230k+ strings.'
      },
      {
        icon: 'sliders',
        tag: 'Improved',
        title: 'Project menu & global progress',
        description:
          'Auto-opens your last project straight into Translate, adds nested File → Open Project menus, and displays live progress across every tab.'
      },
      {
        icon: 'history',
        tag: 'Improved',
        title: 'Cloud Sync, updates & setup',
        description:
          'Live progress pills for Google Drive sync and app updates, a precise 4-stage Windows installer progress bar, and built-in Release History.'
      }
    ]
  },
  {
    version: '1.0.3',
    date: 'Dec 4, 2026',
    headline: 'Sharper search, customizable row controls, and workspace notes.',
    highlights: [
      {
        icon: 'search',
        tag: 'New',
        title: 'Translation search & warnings',
        description:
          'Unordered word matching, Starts/Ends with filters, English-overlap highlighting, and confirmed removal of reviewed warnings.'
      },
      {
        icon: 'sliders',
        tag: 'New',
        title: 'Customizable row controls',
        description:
          'Reorder or hide row controls from Settings across Translate, Dialogue Nodes, and Game Data, plus Reveal in Translate.'
      },
      {
        icon: 'swords',
        tag: 'New',
        title: 'Game Data & objectives',
        description:
          'Added Tutorials, Inspiration, and Beards, plus improved Add/Edit associations with multiple descriptions per quest objective.'
      },
      {
        icon: 'notes',
        tag: 'New',
        title: 'Notes & Drive sync',
        description:
          'Attach notes to entries or add global workspace notes from the title bar, synced separately via polyhedron-notes.json.'
      },
      {
        icon: 'history',
        tag: 'Improved',
        title: 'Compact change history',
        description:
          'Cleaner before-and-after diff view with readable formatting and colored Larian tags.'
      },
      {
        icon: 'flask',
        tag: 'Improved',
        title: 'Alchemy details',
        description:
          'Browse ingredients and extracts with category translations, recipe associations, and game-style icons.'
      }
    ]
  },
  {
    version: '1.0.2',
    date: 'Nov 25, 2026',
    headline: 'Quick Search from anywhere, Game Data folders, and glossary counts.',
    highlights: [
      {
        icon: 'search',
        tag: 'New',
        title: 'Quick Search',
        description:
          'Select text anywhere and right-click to search matching EN–RO entries with Exact, Starts/Ends with, and content IDs.'
      },
      {
        icon: 'swords',
        tag: 'New',
        title: 'Game Data management',
        description:
          'Link existing Source entries to catalog records, create subfolders, and edit or remove items from the context menu.'
      },
      {
        icon: 'book',
        tag: 'New',
        title: 'Term Glossary counts',
        description:
          'See live occurrence counts for every glossary term in the loaded Source and jump straight to its matches in Translate.'
      }
    ]
  },
  {
    version: '1.0.1',
    date: 'Nov 5, 2026',
    headline: 'Expanded Game Data references, global undo/redo, and layout polish.',
    highlights: [
      {
        icon: 'layers',
        tag: 'New',
        title: 'Structured Game Data references',
        description:
          'Expanded catalog for Quests, Books, Items, Characters, Locations, and Character Creation with side-by-side translation.'
      },
      {
        icon: 'sparkles',
        tag: 'New',
        title: 'Global undo/redo & quality checks',
        description:
          'Added app-wide undo/redo, dialogue-node status summaries, quote-style checks, and updated Gemini model defaults.'
      },
      {
        icon: 'wrench',
        tag: 'Fixed',
        title: 'Matching & editor fixes',
        description:
          'Fixed trailing-whitespace Game Data matches, duplicate text in spell editors, and floating navigation bar spacing.'
      }
    ]
  }
]

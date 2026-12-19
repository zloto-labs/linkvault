# LinkVault — DESIGN.md

The "Shelf" design, as built. Styles live in `app/shelf.css` (classes prefixed `lv-`, in the `components` layer, tokens scoped to `.lv-app`); older screens (login, bookmarklet, transcript page, the New category / Edit link modals) keep their Tailwind styling.

## What only LinkVault shows
A saved video becomes a readable transcript, filed under a coloured category and downloadable as text. The category colour and the transcript are the identity, not decoration. LinkVault does not feed any knowledge base automatically, so the UI never says it does.

## Brand
Logo `public/logo-mark.png`. Wordmark "Link" semibold, "Vault" bold, Geist (`--font-geist-sans`, loaded in `app/layout.tsx`), tight tracking. Product name only: LinkVault.

## Colour
- Tokens (in `app/shelf.css`, light then `.dark`): `--canvas` #fafafa / #0a0a0a, `--surface` #fff / #131315, `--ink` #18181b / #ededed, `--muted`, `--line`, `--action` indigo #4f46e5 (the one primary action per screen; `--action-text` #a5b4fc in dark), `--ok` #065f46 / #34d399, `--bad` #b91c1c / #f87171, `--tint` 12% / 20%.
- Category colours are the only accent family: the stored per-category colour (the 12 `--cat-*` presets in `globals.css`). Text on a category colour follows the product's rule, `isLightColor` in `lib/utils.ts` (luma above 160: black text, otherwise white), applied in `app/components/categoryStyle.ts`. Some white-text pairs are below 4.5:1 (down to 2.28:1 on green); that is how the product has always been and is a separate decision.
- Uncategorized is one grey: `--unc` zinc-300 with zinc-900 text (zinc-700 / zinc-100 in dark).
- The page behind the cards is `--canvas`; the product's `--background` is unchanged for the other screens.

## Signature
The coloured band at the top of every page (`CategoryBand.tsx`): the category colour at 12% (20% in dark) with a 4px line of the full colour across the top. All links and Search use neutral grey. On All links each category is a shelf (`Shelf.tsx`) washed in 7% of its colour; a category page is a grid.

## Type and space
Geist 400/500/600/700; Geist Mono only for technical error text. Scale 12 / 13 / 14 / 15 / 16 / 17 / 20 / 24 / 32 (16 for phone inputs so iOS does not zoom, and the phone transcript). Transcript: 15px (16px phone), line height 1.7 to 1.75, paragraphs of three sentences (`transcriptParagraphs` in `lib/links.ts`). Titles, summaries and transcripts use `dir="auto"` (hashtags in a `<bdi>`, `lib/text.ts`); interface labels stay English.
Radius: 14px cards, thumbnails, large inputs and 48px buttons; 10px for 36–44px buttons, rows and phone thumbnails; pills fully rounded.

## Cards (`LinkCard.tsx`)
- Picture and the whole title block are links that open the page in a new tab (the clamp is on the link itself). Long-press (450 ms) or right-click anywhere on a card opens the action menu, and the click after a long press is swallowed.
- Parts of a card (picture, title, domain line, status line, search snippet) sit on the rows of a CSS subgrid (each card spans 5 grid rows), so within a row the domain line, status label and ⋮ share one line across cards. Phone grids are `repeat(2, minmax(0, 1fr))`; from 601px `repeat(auto-fill, minmax(170px, 1fr))`.
- Status label: "Transcript" (emerald), "Failed" (red), "Transcribing" (indigo, spinner), with a chevron, opening the link sheet. On a phone it is a pill: 12% tint of its colour, a 2px ring of the same tint, chevron at the right.
- On a phone a card with no status puts its search snippet on the status row, so no empty line shows; home shelves keep a fixed 20px status row.
- ⋮ at the right end of the domain line (phone; on a computer it shows over the picture on hover).

## Target sizes (measured in the build, not aspirational)
- Phone ⋮: 44 × 44px, starting 4px above the domain line and ending 6px past the picture's right edge; 36 × 44px at 340px width and below, so it does not cover the end of a status pill.
- Phone status pill: the pill is 16px high; its target runs from the pill's left edge to 10px past its right edge, 4px above and 24px below it, 44px high in total (45px measured). Shelf rows have 24px of bottom padding so this is not clipped.
- Computer status label: 16px label, 24px high target (mouse only). Computer ⋮ over the picture: 32 × 32px.
- Buttons in the band, sheet, dialogs and bars are 44px or more on a phone, except the 36px bulk-bar buttons on a computer.

## Components
App shell: `Sidebar.tsx` (computers), `MobileChrome.tsx` (phone bar, search, sticky chips), `MobileMenu.tsx`. Page: `app/page.tsx`. Band: `CategoryBand.tsx`, `DirectAddLinkBar.tsx` (paste or bookmarklet, saves to Uncategorized). Lists: `Shelf.tsx`, `LinkCard.tsx`. Link sheet: `LinkSheet.tsx` (right panel on a computer, full screen on a phone; one action by state). Dialogs: `Dialog.tsx` (floating card on a computer, bottom sheet on a phone) used by `LinkActionsMenu.tsx`, `MoveList.tsx`, `DirectDialogs.tsx`, `CategoriesDialog.tsx`, `ThemeDialog.tsx`, `CategoryActions.tsx`. Selection: `BulkMoveBar.tsx`. Pure helpers with tests: `lib/categories.ts`, `lib/links.ts`, `lib/text.ts`.

## One primary action per screen
| Screen | Primary |
|---|---|
| Library / category | Save link |
| YouTube link, no transcript | Transcribe video |
| Link with a transcript | Download transcript |
| Failed transcription | Retry transcription |
| Transcribing | none, a "Transcribing…" status |
| Other link | Open source |

## Never
A stats row, a monospace label over headings, a headline gradient, a purple glow, emoji used as icons (category emoji is data), invented content or counts.

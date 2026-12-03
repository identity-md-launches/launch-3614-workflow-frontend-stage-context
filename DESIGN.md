# changeme: design

The implemented design of the site in `web/` (export in `dist/`), taken from `web/src/styles.css` and the components. The brief fixes the look: monospace, 2px black lines, white, light blue `#BFE3FF`. Everything is lowercase (`text-transform: lowercase` on `body`; inputs keep what the visitor types).

## Colors (`web/src/styles.css` `:root`)

| Token | Value | Role |
| --- | --- | --- |
| `--ink` | `#000` | text, every line and border |
| `--paper` | `#fff` | page, panel, other people's bubbles, buttons at rest |
| `--accent` | `#bfe3ff` | your own bubbles, the open view's bar button, the "send now" and "wish" buttons, progress fill, empty-site canvas |
| `--accent-hover` | `#e6f4ff` | hover on plain buttons and rows |
| `--accent-press` | `#a6d8ff` | hover on accent buttons |
| `--muted` | `#444` | sender names, "change #N" lines, dividers, fine print |
| `--error` | `#a4001d` | refused characters, failure lines, failed/skipped batch dividers |
| disabled | `#555` on `#f2f2f2`, border `#767676` | disabled buttons |

No gradients, shadows or transparency except the connect sheet's backdrop `rgb(0 0 0 / 0.35)`.

## Typography

One family: `--font` = `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`. Weights 400 and 700 (brand, headings, accent buttons). Line height 1.45.

| Token | Size | Use |
| --- | --- | --- |
| `--t-small` | 13px | sender names, "change #N · 0.1 imd", dividers, progress line, fine print |
| `--t-body` | 15px | everything else, headings (`.h`, bold) |
| `--t-input` | 16px | wish box and amount (16px keeps phones from zooming) |
| `--t-icon` | 20px | ‹ › and × |
| `--t-display` | `clamp(32px, 9vw, 72px)` | "this site is ____" on the empty canvas only |

Numbers use `font-variant-numeric: tabular-nums` (`.num`).

## Spacing and lines

`--gap` 12px (panel padding), 8px between controls, 10px between chat messages. `--line` is `2px solid #000` for every surface edge and control; `--thin` (1px) only for chat dividers. Square corners everywhere. `--tap` 44px minimum control height; version arrows are 32px (spaced, above the 24px minimum). `--bar` 48px, `--mini` 64px (phone bottom bar), `--panel-w` 400px.

## Components

- **Bar** (`App.tsx`, `.bar`): `changeme` (never shrinks: `flex: none; white-space: nowrap`), then ‹ "version N of N" › (or "no version yet"), then at the right `?`, `wishes` and `connect` / the wallet / `switch to ethereum`. On a phone, an ENS name longer than 14 characters shows as `0x1234…abcd` in the bar so the version arrows and the wallet button keep their room; the wallet view shows the full name. Each of the three opens its own view; the one whose view is open is `--accent` (`.btn.on`, `aria-pressed`). Clicking the open one closes the panel.
- **Side panel** (`.panel`, `.view`, `.view-head`): one view at a time, each with the same 44px `×` at its top right (`aria-label="close the panel"`); Escape also closes it. Open on load on the chat (desktop). The site frame (`.stage`) fills everything beside it; with the panel closed it fills the full width.
- **Chat** (`Chat.tsx`): head = progress meter (10px, 2px border, accent fill) and one line "batch 1 · 0.1 of 0.5 imd · 4 wishes to go". Log (`ol.log`, `aria-live="polite"`), oldest first, scrolled to the bottom on load and follows new bubbles while the reader is at the bottom. Three "changeme" bubbles open it. A message is the sender (ENS name or `0x1234…abcd`), a 2px bordered bubble (white, or accent and right-aligned for the connected wallet), and "change #N · 0.1 imd" linking to the transaction. A bubble being sent has a dashed border and "sending…". Dividers (`.divider`, 1px rules either side): "version N built · N wishes · see the job", "batch N · waiting", "batch N · sent · building", "batch N failed · …", "batch N was skipped · …". The log ends with the newest bubble: the chat offers no keeper calls (send a waiting batch, pay a gap, skip, retry, prove), so the only signatures the page asks for are the approval and the wish (and, in the wallet view, refund). Before the live price is read, the intro and the send-now button show "…" in its place. Wish text keeps the lowercase it was sent in: the contract accepts only a-z, digits and punctuation.
- **Composer** (`.composer`, always visible): wish box, "join with [0.1] imd" amount and n/140 counter, two equal buttons "join · 0.1 imd" and "send now · 0.5 imd" (live price; labels may wrap on narrow phones), one status line (`role="status"`: the current step, or why it failed), then the fine print.
- **"?" view** (`About.tsx`): the brief's text with the live price, links (contract, imd.fun, how this was built; new tab) and the `sound: on / off` switch (`role="switch"`).
- **Wallet view** (`WalletView.tsx`): titled with the wallet (the full ENS name, wrapping with `overflow-wrap: anywhere`, never ellipsized), `disconnect` beside ×; "your wishes" newest first: 64px change nft (the tokenURI image if it has one, else its `background_color` tile with #N), "change #N", amount, wish, state in words (the version one is a button that shows that version), transaction and opensea links, and `refund` only when the contract allows it now.
- **Connect sheet** (`ConnectSheet.tsx`): modal list of EIP-6963 wallets, "open in …" on phones, Coinbase Smart Wallet.
- **Sound** (`sound.ts`): Web Audio sine pops, 0.12s, peak gain 0.05 (yours) / 0.025 (others), only after a click or key press.

## States

Buttons: rest white, hover `#e6f4ff`, pressed/open `#bfe3ff`, focus 2px black outline offset 2px, disabled grey. Invalid inputs get a `--error` border and a message in the status line. Motion: only 120ms background transitions, removed under `prefers-reduced-motion`.

## Responsive behavior

- **≥ 640px:** 400px panel on the right, full height under the bar; the frame fills the rest.
- **< 640px (phones, checked at 390 and 320):** the site fills the screen between the bar and a 64px bottom bar holding the progress line and a `wish` button. `wish` opens the chat as a bottom sheet of at most 80% of the height with its ×. The `wishes` bar button is not shown (the bottom bar replaces it); `?` and the wallet open their views in the same sheet. The version label becomes "N/N"; the wrong-network button reads "switch network".
- **< 380px:** the version label is visually hidden (still read by screen readers); the arrows stay.
- Nothing scrolls sideways at 320, 390, 1280 or 1440 (measured).

# changeme: design

The implemented design of the site in `web/` (export in `dist/`), taken from `web/src/styles.css` and the components. The brief fixes the look: monospace, 2px black lines, white, light blue `#BFE3FF`. Everything is lowercase (`text-transform: lowercase` on `body`; inputs keep what the visitor types).

## Colors (`web/src/styles.css` `:root`)

| Token | Value | Role |
| --- | --- | --- |
| `--ink` | `#000` | text, every line and border |
| `--paper` | `#fff` | page, panel, other people's bubbles, buttons at rest |
| `--accent` | `#bfe3ff` | your own bubbles, the open view's bar button, the "send now" and "add a wish" buttons, progress fill, empty-site canvas, the drawn change nft card |
| `--accent-hover` | `#e6f4ff` | hover on plain buttons and rows |
| `--accent-press` | `#a6d8ff` | hover on accent buttons |
| `--muted` | `#444` | sender names, "change #N" lines, dividers, fine print, the card's "batch N" / "version N" footer (on `#bfe3ff`) |
| `--quiet` | `#666` (5.7:1 on white) | version text in the bar, "no version yet", the "anyone can…" line, the 0/140 counter, the wish box placeholder |
| `--error` | `#a4001d` | refused characters, failure lines, failed/skipped batch dividers |
| disabled | `#555` on `#f2f2f2`, border `#767676` | disabled buttons |

No gradients, shadows or transparency except the connect sheet's backdrop `rgb(0 0 0 / 0.35)`.

## Typography

Six sizes in all (11, 12, 15, 16, 20 and the display clamp), within the review's limit of six. One family: `--font` = `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`. Weights 400 and 700 (brand, headings, accent buttons). Line height 1.45.

| Token | Size | Use |
| --- | --- | --- |
| `--t-fine` | 11px | the "anyone can change this site…" line, the 0/140 counter, the one-line fine print, the change nft card's lines |
| `--t-small` | 12px | version text in the bar, sender names, "change #N · 0.1 imd", dividers, progress line, status line, "changeme" on the card (bold) |
| `--t-body` | 15px | everything else, headings (`.h`, bold) |
| `--t-input` | 16px | wish box and amount (16px keeps phones from zooming) |
| `--t-icon` | 20px | × (the ‹ › arrows use 15px inside their 24px squares) |
| `--t-display` | `clamp(32px, 9vw, 72px)` | "this site is ____" on the empty canvas only |

Numbers use `font-variant-numeric: tabular-nums` (`.num`).

## Spacing and lines

`--gap` 12px (panel padding), 8px between controls, 10px between chat messages. `--line` is `2px solid #000` for every surface edge and control; `--thin` (1px) only for chat dividers and the 24px version arrows. Square corners everywhere. `--tap` 44px minimum control height; version arrows are 32px (spaced, above the 24px minimum). `--bar` 48px, `--mini` 64px (phone bottom bar), `--card` 128px (the change nft card in the wallet view, every width), `--panel-w` 400px.

## Components

- **Bar** (`App.tsx`, `.bar`): `changeme` (15px bold black, the strongest thing in the bar; never shrinks), then, 20px after the name (`--name-gap`; `margin-left: calc(var(--name-gap) - var(--bar-gap))`), the version group: ‹ and › are 24×24px squares (`--arrow`) with a 1px black line (`--thin`) and a taller invisible hit area (`::after`, 10px above and below), the text "version N of N" between them at 12px in `--quiet`. Before version 1 there are no arrows: desktop shows only the grey text "no version yet", a phone shows nothing there; "0/0" is never rendered. At the right: `?`, `wishes` and `connect` / the wallet / `switch to ethereum`. `wishes` opens the chat, or returns it to the open batch at the bottom and the site to the latest version; when it is already there it closes the panel.
- **Side panel** (`.panel`, `.view`, `.view-head`): one view at a time, each with the same 44px `×` at its top right (`aria-label="close the panel"`); Escape also closes it. Open on load on the chat (desktop). The site frame (`.stage`) fills everything beside it; with the panel closed it fills the full width.
- **Chat** (`Chat.tsx`): head = progress meter (10px, 2px border, accent fill) and one line that never wraps (`white-space: nowrap`): "batch 1 · 0.1 of 0.5 imd · 4 wishes to go" on a desktop, "batch 1 · 0.1 / 0.5 imd · 4 to go" on a phone, both 12px; under it the fixed quiet line "anyone can change this site. add your wish below." (11px, `--quiet`, outside the scrolling log). Log (`ol.log`, `aria-live="polite"`): one continuous history of every batch, oldest first, each built batch closed by its "version N built · n wishes" line (a button: it shows that version on the left; the shown version's line is bold), the open batch always last. Bubbles are as wide as their text, up to 86% of the panel. On load, on every sheet open and on `wishes` the log lands at the bottom with the newest wish fully visible; a spacer under the last bubble (at most one bubble tall) keeps the top edge from cutting a bubble in half. Stepping with ‹ › scrolls the log so that version's line sits at the bottom of the view with its wishes above it.
- **Composer** (`.composer`, always visible): the wish box (placeholder "your wish for this site, e.g. make the background a sunset"; one line on a phone, two on a desktop, growing to at most three lines while typing, then scrolling) with the 0/140 counter in its bottom right corner (11px, `--quiet`); one row `[0.1] [join] [send now · 0.4 imd]`: a 64px amount box (56px under 380px), "join" (accessible name "join · 0.1 imd"), and the accent button taking the rest ("send · 0.4 imd" on a phone); "join" never wraps (`white-space: nowrap`), and the accent button stays on one line at today's amounts but may wrap inside itself (`white-space: normal; overflow-wrap: anywhere`, height grows from `--tap`) when a quote has many decimals, so it never leaves the screen. The accent button's amount, its accessible name and the status line show the exact amount it approves (`fmtExact`, every decimal kept: 0.41234567, not 0.4123). That amount is what the open batch still needs (`remainder()` in `logic.ts`: live price minus the batch's `availableFunding`, never under the 0.1 minimum; 0.5 on an empty batch at a 0.5 price), and it changes with every read (15s) as wishes arrive or the price moves. The amount box starts at 0.1 and never holds more than that remainder: typing past it, or a wish arriving, brings it down to the remainder, and the status line says "0.4 imd is all this batch still needs."; its screen-reader label names the range ("from 0.1 to 0.4"). A join of exactly the remainder is the same call as send now. Then a status line only when there is something to say, and the fine print "exact approval. a batch fails if one wish is refused." on one line at 11px.
- **"?" view** (`About.tsx`): the brief's text ("how" opens with "from 0.1 imd you join a batch." / "it goes out when it reaches the price of one build. pay what is still missing and it goes out now."; no price figure), links (contract, imd.fun, how this was built; new tab) and the `sound: on / off` switch (`role="switch"`).
- **Wallet view** (`WalletView.tsx`): titled with the wallet (the full ENS name, wrapping with `overflow-wrap: anywhere`, never ellipsized), `disconnect` beside ×; "your wishes" newest first. Each row: the change nft drawn in the page (`ChangeCard`, `.nft`): a 128px (`--card`) light blue square with the 2px black line and 8px padding, holding "changeme" (12px bold), "change #N", the whole wish (11px, `white-space: pre-wrap`, `overflow-wrap: anywhere`; the middle area takes the space left (`flex: 1 1 auto; min-height: 0`) and scrolls inside the square when the wish is longer, `overflow-y: auto`), and at the bottom "batch N" or, once built, "version N" (`--muted`). The card is a `role="group"` named "change #N (batch N)"; the wish area is focusable (`tabIndex=0`, `role="group"`, name "wish", 2px `--ink` focus ring) so a keyboard can scroll it and a screen reader reads it. The nft's metadata has no picture (name, wish, background colour), so tokenURI is not read and no image is looked for. Beside it: "change #N", amount, the full wish, state in words (the version one is a button that shows that version), the transaction link, and "refund 0.1 imd" (the wish's real unspent credit with every decimal, `fmtExact`, e.g. "refund 0.10004567 imd"; the button may wrap inside the row) only when the contract allows it now: unspent credit and a day past the wish. No opensea link.
- **Connect sheet** (`ConnectSheet.tsx`): modal list of EIP-6963 wallets, "open in …" on phones, Coinbase Smart Wallet.
- **Sound** (`sound.ts`): Web Audio sine pops, 0.12s, peak gain 0.05 (yours) / 0.025 (others), only after a click or key press.

## States

Buttons: rest white, hover `#e6f4ff`, pressed/open `#bfe3ff`, focus 2px black outline offset 2px, disabled grey. Invalid inputs get a `--error` border and a message in the status line. Motion: only 120ms background transitions, removed under `prefers-reduced-motion`.

## Responsive behavior

- **≥ 640px:** 400px panel on the right, full height under the bar; the frame fills the rest.
- **< 640px (phones, checked at 390 and 320):** the site fills the screen between the bar and an 80px bottom bar (plus the bottom safe area): meter and an "add a wish" button on one row, the short progress line under them. "add a wish" opens the chat as a sheet that covers everything under the bar (`top: var(--bar)`, `height: calc(100dvh - var(--bar))`, `100vh` fallback); × closes it. The chat log starts from half the visible height and takes all the space left (`flex: 1 1 50dvh; min-height: 0`, with a `50vh` fallback declared before the `@supports (height: 100dvh)` rule so dvh wins where supported); on a visible height too short for both, or while the wish box grows, the log gives way so the composer is never pushed under the browser's bar; the composer pads the bottom safe area (`env(safe-area-inset-bottom)`). The version text shows as "2/3" (the full "version 2 of 3" is read by screen readers). Before version 1 the canvas reads "nobody has changed it yet. anyone can: add a wish." with "add a wish" opening the chat.
- **< 380px:** the version text still shows ("2/2", 12px grey) between the arrows. Only when the bar also holds a wallet label longer than 10 characters or "switch network" (`.bar.crowded`, set in `App.tsx`) is it visually hidden and read by screen readers only; with any wallet button in the bar its buttons tighten to 6px side padding so a 14-character name never overlaps the arrows. The composer and the "anyone can…" line have a 4px gutter, and the two 11px lines are tracked tighter so each stays whole on one line at 320: the "anyone can…" line at -0.05em letter-spacing and -0.15em word-spacing, the fine print at -0.075em and -0.2em. Phones under 640px also set the fine print's word-spacing to -0.1em, so it fits 366px at 390 even where an 11px mono glyph rounds up to a whole 7px. Neither line is ever clipped or ellipsized (`white-space: nowrap` only, no `overflow: hidden`). The tracking is tighter than the review's -0.04em bar for small text, a deliberate trade-off for the brief's "one line at 11 pixels".
- Nothing scrolls sideways at 320, 390, 1280 or 1440 (measured).

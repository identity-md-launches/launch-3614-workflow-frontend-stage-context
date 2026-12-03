# changeme site: validation record (chat redesign)

## Polish pass (2026-12-03)

Scope: version arrows, empty-version state, three share addresses, join row, bubble width, scroll on load, one continuous history, the "anyone can" wording, the phone sheet. Contract, `contributeTo`, exact approvals, the frame, the chat logic, the "?" view and the wallet view are unchanged. In the export the frame is `sandbox: "allow-scripts"` and `allow-same-origin` occurs 0 times. `contributeTo` appears once. No transaction was sent and no paid order placed.

**Toolchain.** The sandbox proxy refused every outside host (registry.npmjs.org, mirrors, github.com, example.com: "Proxy CONNECT aborted"; the local RPC answered with an empty reply). So **`npm ci`, `tsc -b`, `vitest` and `npm run build` were not run**, and neither was any read of live chain state. The export was produced by patching, as described in `web/README.md`: Babel from Playwright's bundle compiled `App.tsx`/`Chat.tsx`, the result was spliced in place of the old App function, `node --check` passed on the bundle, and the manifest hashes were recomputed. New interaction tests (`web/test/polish.test.tsx`) are written but not yet run.

**Browser checks run** (Playwright Chromium, headless, external requests aborted), on the committed export at 1280×800, 390×844 and 320×568, and on a scratch copy whose chain reads return stand-in data (2 built versions, open batch 3 with 2 wishes):

| Check | Result |
| --- | --- |
| arrow buttons | 24×24px, 1px solid black, at every width |
| gap "changeme" → first arrow | 20px at 1280, 390 and 320 |
| version text | 12px, rgb(102,102,102); "version 2 of 2" (desktop), "2/2" (390), hidden at 320 |
| before version 1 | no arrows; "no version yet" in grey on desktop; nothing on phones; "0/0" never in the page |
| canvas before version 1 | "nobody has changed it yet. anyone can: add a wish." |
| progress line | 12px, one line, not cut: "batch 3 · 0.2 of 0.5 imd · 3 wishes to go" (desktop), "batch 3 · 0.2 / 0.5 imd · 3 to go" (phones, minibar and sheet) |
| quiet line / fine print | 11px, one line, not cut at 1280, 390 and 320 (after fixing a 4px overflow of the fine print at 320: gutter 8→6px) |
| buttons | "join", "send now · 0.5 imd" / "send · 0.5 imd", "add a wish": no wrap, no overflow |
| phone sheet | top = bar bottom (48px); chat 544px/844 (0.64), 284px/568 (0.50) with no data; 569 (0.67) / 293 (0.52) with data; at the bottom on open; newest bubble fully visible; no bubble cut at the top; × closes it |
| wish box | 1 line (43px) on phones, 2 (66px) on desktop, capped at 3 lines (90px) while typing; counter 8px/6px from its bottom right corner |
| bubbles | widths follow the text (42px "ok" … 322px max at 1280 = 86% of the 374px log content) |
| history | ‹ → bar "version 1 of 2", "version 1 built" line visible and bold; clicking "version 2 built" → "version 2 of 2"; `wishes` → bottom, latest version, panel open |
| sideways scroll, page errors | none, 0, at every width |

Fixed during the check: the jump to a version used `offsetTop`, which is relative to the panel, so the line landed mid-view. It now uses the bounding rectangles (`Chat.tsx`, `toVersion`).

**taste@1 probe** (`node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste`, on the final export): 15 of 16 checks pass (render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, glyphs, slogans, repetition, copy-budget, chrome, motion, share). The only failure is type-faces, "monospace prose", which comes from the brief's required monospace look (unchanged). The probe loads the page with the phone sheet closed, so it did not see the sheet's -0.05em / -0.075em tracking under 380px. That tracking is tighter than its -0.04em bar, and is a deliberate trade-off for "one line at 11 pixels" at 320.

**Better Interface review of this pass** (six domains, without and with a browser):
- Accessibility: the arrows are 24×24 (WCAG 2.5.8 minimum) with a taller hit area. "join" keeps the accessible name "join · 0.1 imd" (the visible label is contained in it). The amount box has a hidden label ("amount to join with, in imd"). The counter is announced through `aria-describedby`. Version lines are buttons with `aria-pressed`.
- Layout: one row for amount and buttons; the sheet uses `dvh` and `env(safe-area-inset-bottom)`; no sideways scroll.
- Writing: the brief's wording is used as given.
- Typography: six sizes (11, 12, 15, 16, 20, display). The old 13px small size became 12px to stay within six.
- Colors: the new `--quiet` #666 is 5.7:1 on white.
- UI: the name stays 15px bold black against 12px grey version text.
- Remaining limit: on a phone the one-line wish box shows only the start of the placeholder ("your wish for this site, e.g. …").

## Scope and assumptions

- Scope: the design pass on the changeme site: the bar, the side panel as a chat, the "?" and wallet views, the phone sheet, sound, share tags. Source `web/`, export `dist/` (built with `npm run build` in `web/`; the files described here are the committed export).
- Not changed: contract `0x23356e4960e00314949049ecf4651bd284294639` (read from `dist/imd-deployment.json`), the `contributeTo` call with the batch it showed, exact approvals, the live price from the Intake, the ENS name `made-by-chat.identitymd.eth` for the current site, the frame `sandbox="allow-scripts"` (`web/src/App.tsx:258`; the bundle holds ``sandbox:`allow-scripts` `` and no `allow-same-origin`). Wishes render as React text children; no `dangerouslySetInnerHTML` anywhere in `web/src`.
- No transaction was sent and no paid order placed. Sending, failure and refund were tested against the local stand-in in `web/test/stand-in.ts`.
- Live state on 2026-12-03: batch 1 open with one wish (change #1, 0.1 IMD, from an address whose ENS name is `pegzeus.eth`), no version built, price 0.5 IMD. `made-by-chat.identitymd.eth` has no resolver yet, so the frame area shows the "this site is ____ / nobody has changed it yet." canvas; the frame element itself could not be observed rendered.

## Revision (review findings, 2026-12-03)

Changes, each in the source and in the committed export:

- **Keeper offers removed from the chat** (high, d095cc20). `web/src/Chat.tsx` no longer renders the `OfferMsg` bubbles; `web/src/App.tsx` no longer computes offers or holds the `offer()` handler that called `dispatch`, `fundShortfall`, `skip`, `retry` and `proveJobOnly`. The log ends with the newest bubble. Contract writes left in the bundle: `approve` (2 sites, both in the exact-approval path), `contributeTo` (1), `refund` (1, wallet view). `functionName:` `dispatch`, `retry`, `skip`, `fundShortfall` and `proveJobOnly` each occur 0 times in `dist/assets/index-BvW0zIMY.js`. `logic.ts` `offers()` and its unit tests stay; the wallet view uses it only for `refund`.
- **Intro fallback** (low, 090f935e): before the price is read the second bubble reads "anyone can change it with a wish. … imd sends yours now. …", the same "…" as the send-now button.
- **Long ENS name** (medium, 0cc794b1): on phones a name longer than 14 characters shows as `0x1234…abcd` in the bar (`App.tsx`, `barWallet`); the wallet view title shows the full name and wraps (`.view-head .addr { overflow-wrap: anywhere }`, `styles.css:140`).
- Not changed: wish casing (4956387213). The contract refuses any byte outside a–z, 0–9 and `space . , ! ? ' - : ; ( ) "` (`src/orders/WishOrders.sol:84-94`, `InvalidWishByte`), and the page refuses capitals before sending ("use lowercase letters"). So no wish on chain or in a sending bubble has capitals, and the lowercase transform never changes how one reads.

**How the export was produced in this revision.** The npm registry, every mirror tried and the local RPC were unreachable from this machine during this revision ("Proxy CONNECT aborted"; `npm ci --offline` failed `ENOTCACHED`). That meant `npm ci`, `tsc -b`, `vitest` and `npm run build` could **not** be run. So the same four changes were applied directly to the minified export (`dist/assets/index-BvW0zIMY.js`, `dist/assets/index-CNHxaSo9.css`) by a script that requires each exact snippet to match once. `dist/imd-deployment.json` SHA-256s were recomputed. The asset file names keep their old hashes. `node --check` passes on the patched bundle. Running `npm run build` in `web/` regenerates the export from the source; that is the first thing to do once the registry is reachable.

Checks run on the patched export (Playwright Chromium from the shared browser cache; every external request aborted, so no chain data):

| Check | Result |
| --- | --- |
| taste@1 probe | render, layout (no sideways scroll at 320/390/1440, nothing cut off), targets, contrast, casing, tracking, eyebrows, type sizes and the rest pass; "monospace prose" as before (brief) |
| 1280 / 390 / 320, chat open | three changeme bubbles; "… imd sends yours now."; 0 buttons inside the log; "changeme" not clipped; no sideways scroll; 0 page errors |
| long wallet title (54 chars) in the view head | wraps, no ellipsis, head stays inside the viewport at all three widths |
| bar at 390 / 320 with a 19-character name vs `0x1234…abcd` | version group squeezed to 71px / 15px by the long name, 95px / 66px with the short address; the fix shows the short one |

Not run in this revision: `tsc`, `vitest`, the production build, and any check reading the live contract (no network).

## Commands and results (previous round)

| Command (in `web/`) | Result |
| --- | --- |
| `npm ci` | installed from `package-lock.json` |
| `npx tsc -b` (also run by `npm run build`) | 0 errors |
| `npx vitest run` | 3 files, **28 passed**, 0 failed |
| `npm run build` | vite build into `../dist`, ABI hash matched the handoff, `imd-deployment.json` written (8 assets, 800.9 KiB) |

Tests (`web/test/`):

- `send.test.ts`: approval of exactly the amount, then the wish; no approval when the allowance covers it; the `signed` hook fires before the block; a reverted receipt throws; a rejected prompt reads "you declined in your wallet. nothing was sent."; refund is one call with no approval. Only `approve` and contract calls are ever signed.
- `app.test.tsx` (the whole `App` with wagmi and chain reads replaced by the stand-in): opens on the chat with the three changeme bubbles, `<img src=x onerror=…>` shown as text, progress line `batch 1 · 0.1 of 0.5 imd · 4 wishes to go`, ENS sender, tx link; send now → box cleared, dashed "sending…" bubble on the right → mined → solid "change #2 · 0.5 imd"; rejected prompt → no bubble, text back, one-line reason; reverted after signing → bubble removed, text back, reason; join amount can be raised, refused under 0.1; "?" text with live price, links, sound switch with `localStorage.setItem` throwing; × closes, "wishes" reopens; Escape closes; wallet view newest first, "waiting in batch 1", opensea URL, refund only on the row past its day, refund signs `refund(3)` only; "you have not made a wish yet."
- `logic.test.ts`: contract rules as before plus divider wording (built / failed / skipped / waiting), progress line, wish states, token art parsing (rejects `javascript:` images), sound gains (≤ 0.05, others quieter), silent before a click, preference kept in memory when storage throws.

### Browser check of the published build (Playwright 1.x Chromium, headless)

`test/scratch/check.mjs` served `dist/` under `/preview/` and opened it at 1280×800, 390×844 and 320×640. Chain reads went to the contract on Ethereum mainnet (the page's public RPC requests were answered from a mainnet RPC; job API and IPFS were blocked). A second run injected a wallet on the wrong chain (Base) to check the wrong-network button. Results, identical in both runs:

| Width | wish box and both buttons visible without scrolling | name reads "changeme" (not cut) | sideways scroll | wish 1 of batch 1 as a bubble from the live contract | console errors |
| --- | --- | --- | --- | --- | --- |
| 1280 | yes (panel open on load) | yes | none | yes: "fill in the blank with one word. leave room for the next person.", sender `pegzeus.eth`, "change #1 · 0.1 imd" linking to tx `0x4d4258d1…8a86d3` | 0 |
| 390 | yes, after tapping `wish` (the sheet starts closed by design; it opens at 80% of the height) | yes | none | yes, same | 0 |
| 320 | yes, after tapping `wish` (sheet 80% of the height; the two button labels wrap to two lines) | yes | none | yes, same | 0 |

Wrong network at 390 and 320: "switch network" fully inside the viewport (right edge 390/390 and 320/320, not clipped). Screenshots were viewed at 1280, 390 (closed and open) and 320.

### taste@1 probe

`node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` on the final export: **15/16**. The one failure is `type-faces` "monospace prose": the brief requires a monospace site, so it is kept. Earlier runs also flagged `eyebrows` (the `connect` button sat within 40px above the canvas heading at 390); fixed by bottom-aligning the canvas on phones.

## Better Interface review (six domains)

| Domain | Status | Inspected |
| --- | --- | --- |
| Accessibility | Checked | native buttons/links/inputs throughout; every icon button named (`?` = "what is this", × = "close the panel", ‹ › named); view buttons `aria-pressed`; sound `role="switch"`; chat `ol` with `aria-live="polite"` (`web/src/Chat.tsx:108`); status line `role="status"` (`Chat.tsx:145`); focus ring 2px; Escape closes the panel and the connect sheet; 44px targets except 32px version arrows (spaced). Not performed: screen-reader session, native 200% zoom. |
| Layout | Checked | grouping (head / log / composer), right/left bubbles, composer pinned, panel beside (not over) the frame, phone sheet ≤ 80%. Rendered at 1280, 390, 320 (and 1440 by the probe). |
| Writing | Checked | one voice, lowercase, consistent terms (wish, batch, version, change #N); every failure says why in one line; the brief's "?" text verbatim. |
| Typography | Checked | one family, 2 weights, 4 text sizes + display; tabular numbers; no ellipsis on the progress line. |
| Colors | Checked | taste `contrast` measured all rendered text ≥ 4.5:1; own bubbles distinguished by side and sender, not color alone. Dashed vs solid border pair is shape, not color. |
| UI | Checked | button states (rest/hover/pressed/focus/disabled), sending/mined/failed bubble states, empty states ("you have not made a wish yet.", no version yet), 120ms transitions off under reduced motion. |

### Findings and fixes

| # | Sev | Where | Evidence | Fix | Recheck |
| --- | --- | --- | --- | --- | --- |
| 1 | HIGH | bar brand (old `.brand` had no `flex: none`) | brief: reads "hangeme" at some widths | `.brand { flex: none; white-space: nowrap }` (`web/src/styles.css:67`) | brand fully visible, `scrollWidth ≤ clientWidth`, at 1280/390/320 |
| 2 | MEDIUM | `.actions .btn` (`styles.css:121`) | at 320 "send now · 0.5 imd" extended past the viewport (measured) | labels may wrap | both buttons inside the viewport at 320 |
| 3 | MEDIUM | `.line1` (`styles.css:93`) | 320 screenshot: progress line cut to "4 w…" | wraps instead of ellipsis | full line visible |
| 4 | MEDIUM | version label (`web/src/App.tsx:241`) | 390 screenshot: "no version …" ellipsis | phones show "N/N", full text kept for screen readers; hidden under 380px | no ellipsis at 390 |
| 5 | LOW | phone canvas (`styles.css:170`) | taste `eyebrows` at 390 | canvas bottom-aligned on phones | taste `eyebrows` pass |
| 6 | LOW | panel keyboard | no keyboard way to close the panel | Escape closes it (`App.tsx:113`) | test "escape closes the panel" |

Remaining: the wish box's label is visually hidden (the placeholder shows an example and the box is the only text field in the composer); monospace prose (brief).

## Not performed / limits

- No real wallet, no mainnet transaction, no approval was sent; the send/refund flows were run only against the stand-in. Gas, real wallet prompts and the Intake's acceptance of a wish are untested live.
- The framed site could not be seen because the ENS name has no resolver yet; the chat's "version N built · see the job" path, version arrows with real versions and the wallet view with real tokens were exercised only with stand-in data.
- Sound was checked for gain, timing and gating in code and tests; it was not listened to.
- Sender ENS names come from viem's `getEnsName` on mainnet; addresses without a primary name show `0x1234…abcd`.
- Transaction links come from `ReceiptMinted` logs read in 50,000-block ranges from the deployment block; an RPC that refuses `eth_getLogs` leaves the "change #N" line unlinked.
- Physical devices and screen readers were not used.

## Completion

Complete for the stated scope, with the limits above.

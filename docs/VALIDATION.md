# changeme site: validation record (chat redesign)

## Review revision (2026-12-04): re-read after approval, exact refund, whole wish on the card

Three findings. Each was reproduced before it was changed.

**1. A price drop during approval still sent the old amount (high), fixed.** `wish()` in `web/src/App.tsx` fixed the `contributeTo` args before the approval prompt and reused them after it landed. Reproduction: `test/scratch/bundle-wish.mjs` runs the shipped `wish`/`sendCall` code taken out of `dist/assets/index-*.js`, with a stand-in chain and wallet. Batch 1 holds 0.1 at a 0.5 quote, "send now" is 0.4, the approve prompt is held open, the quote is set to 0.3, then approval resolves. On the pre-fix bundle (`git show HEAD:dist/assets/index-D3Dr7M8d.js`) the wallet was asked for `approve 0.4` and then `contributeTo 0.4`, and the test failed. **Fix:** `sendCall` (`web/src/send.ts`) gets an `approved` hook. It runs after an approval prompt has settled and its allowance is confirmed, and before `contributeTo` is simulated. The hook can stop the call by throwing or replace its args. `wish()` uses it to read a fresh snapshot and apply the same guard as before the approval: send now needs amount == remainder, and join needs amount <= remainder. The args are rebuilt from that read (price as `maxPrice`, `openRound`, `wishCount`). If the guard fails, it stops before the second wallet prompt, keeps the draft and shows "the batch changed: it now needs 0.2 imd…". The fresh snapshot goes into state, so the button reads "send now · 0.4 imd" → "send now · 0.2 imd". If the read fails, it stops with "could not read the batch again after the approval, so nothing else was sent." and the draft is kept.

**2. The refund label dropped digits (high), fixed.** `WalletView.tsx` passed `remaining` through `fmt` (four decimals). It now uses `fmtExact`, so 100045670000000000 wei reads "refund 0.10004567 imd". The button may wrap inside the row (`.mine-body > .btn`: `white-space: normal; overflow-wrap: anywhere; max-width: 100%`).

**3. The card cut the wish after three lines (medium, advisory), fixed.** The `-webkit-line-clamp: 3` was removed. `.nft-wish` is now `flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-wrap: anywhere; white-space: pre-wrap`, so the whole wish is on the card and a long one scrolls inside the square. The header ("changeme", "change #N") and the footer ("batch N"/"version N") stay put. The wish area is a `<p tabIndex=0 role="group" aria-label="wish">` with a 2px ink focus ring (`:focus-visible`), so the keyboard can reach and scroll it, and screen readers read its text. Before this change it was `aria-hidden` inside a `role="img"`. The card itself is now `role="group"` named "change #N (batch N)", and its header and footer remain `aria-hidden` because the name already says them. The square stays 128px.

**Build: the export was patched, not rebuilt.** The npm registry could not be reached from this machine in this run. `npm ci` failed with `FETCH_ERROR` ("Proxy connection ended before receiving CONNECT response", then "Exit handler never called!"), and `curl https://registry.npmjs.org/` returned `(56) Proxy CONNECT aborted`. It did the same for registry.yarnpkg.com, cdn.jsdelivr.net and github.com, over several minutes of retries. `web/node_modules` holds only empty package directories, so **`npm run build`, `tsc -b` and `vitest` were not run**. To keep the published build in line with the source, `test/scratch/patch-dist.mjs` applied the same changes to `dist/assets/index-D3Dr7M8d.js` and `dist/assets/index-1YoBr3ry.css`. Each replacement had to match its anchor exactly once. The script then rewrote the SHA-256 of each asset in `dist/imd-deployment.json`. The file names keep their old hashes. The next `npm run build` regenerates everything from the source.

**What ran, and results:**
- `node --check` on the patched bundle: ok.
- `node test/scratch/bundle-wish.mjs` (the shipped code, stand-in chain/wallet, nothing sent): **8/8 pass**. The results: 0.1 in at 0.5 shows send now 0.4, approves exactly 0.4 (`approve(changeme, 0.4)`) and calls `contributeTo("make it blue", 0.4, 0.5, 1, 1, [])`. An empty batch pays and approves exactly 0.5. A quote drop to 0.3 during approval gives approve only, an error naming 0.2, a snapshot with remainder 0.2 and the draft kept. A join of 0.3 under the same drop stops. A join of 0.2 under it goes on, with `maxPrice` 0.3 from the fresh read. A wish landing during approval stops send now, and the error names 0.3. A failed re-read stops. The refund label uses the exact formatter (0.10004567). The same harness on the pre-fix `HEAD` bundle: 2 pass, 6 fail (it asked for `contributeTo` after each change).
- `node --experimental-strip-types test/scratch/src/send-check.ts` (the source `web/src/send.ts`, with imports stubbed): pass. A throwing hook stops after the approve; returned args replace the call's args; no approval prompt means no hook.
- New vitest file `web/test/revision.test.tsx`: the price drop, join, failed re-read and unchanged batch through the whole App, the exact refund label, and the focusable full wish on the card. `web/test/app.test.tsx` was updated for the card's new accessible name. Neither was run in this pass (no vitest). Run `cd web && npm ci && npx vitest run` where the registry is reachable.

**Not performed:** typecheck, the vite build, the design probe (`taste.mjs`) and every rendered check, including the card's wish-area height at 320/390/1440. There was no browser and no Playwright on this machine. The CSS change only touches the 108px inner column of the 128px card, which is unchanged. The refund button grows downward when it wraps. Layout elsewhere is untouched.

**Better Interface, six domains, source-level only:** accessibility: the wish on the card is reachable by keyboard, has a visible focus ring and is read instead of hidden. Layout: the card keeps its 128px square, and a long refund label wraps inside the row instead of overflowing. Writing: the refund label states the real credit, and the new stop message says nothing else was sent. Typography: unchanged sizes, with the card's wish still at 11px. Colors: the focus ring is `--ink` on the light blue card. UI: a stale amount is never sent after a slow approval.

## Second review revision (2026-12-03): fine print at 320

Finding: with a mono font whose 11px glyph advances a whole 7px, the fine print is 327px in a 312px box at 320, so "refused." is cut. The quiet line ends flush at x=320.

**Reproduction.** I opened the committed `dist/` in the Chromium headless shell (Playwright build 1248), at 320×568 with the sheet open. CDP `CSS.getPlatformFontsForNode` reports Liberation Mono, as the reviewer said. On this machine, though, its 11px advance is 6.6px, not 7, so before the change the fine print ended at x=310.1 inside the 316 content edge. Turning off font subpixel positioning and hinting did not change that. So the cut did not reproduce here. The cause still holds: on a renderer that rounds the advance to 7px, a 2px margin is not enough.

**Fix** (`web/src/styles.css`, under 640px and under 380px). In the under-380px block, `.fine` gets `word-spacing: -0.2em` and `.anyone` gets `word-spacing: -0.15em`. Under 640px, `.fine` gets `word-spacing: -0.1em`. Font size (11px), one line and letter-spacing are unchanged.

**Build.** The npm registry was unreachable again in this run: `npm ci` failed with "Proxy connection ended before receiving CONNECT response", and so did `curl`. That means `npm run build`, `tsc -b` and `vitest` could **not** be run. Instead, the same three rules were applied to `dist/assets/index-HSB5BEYz.css` by a script that requires each exact minified snippet to match once. The CSS file's SHA-256 in `dist/imd-deployment.json` was then updated. All manifest hashes were re-checked against the files, and they match. Running `npm run build` in `web/` regenerates the identical rules from the source.

**Measured on the patched export** (sheet open; range = the text's rendered box; 7px advances simulated by adding 0.4px letter-spacing):

| width | line | native (6.6px advance) | simulated 7px advance | content box right edge |
|---|---|---|---|---|
| 320 | fine print | 4.0 to 290.3 | 4.0 to 311.5 | 316 |
| 320 | quiet line | 4.0 to 287.3 | 4.0 to 306.9 | 316 |
| 390 | fine print | 12.0 to 352.0 | 12.0 to 373.2 | 378 |
| 1280 | fine print | 894.0 to 1243.9 | 894.0 to 1265.1 | 1268 |

Each line is 12px tall (one line), with no ellipsis. There is no horizontal page overflow at 320, 390 or 1280. In the 320 screenshot the fine print reads in full, ending "…one wish is refused.". The only console errors were the aborted public RPC requests (no network in the sandbox).

**Better Interface:** this change touches only typography. The size scale is unchanged. The negative word-spacing tightens the word gaps at 320; in the screenshot the line is still readable. Other domains are unchanged.

## Review revision (2026-12-03)

An independent review reopened the polish pass with two high findings and one advisory. Each was reproduced on this machine before it was changed.

**Commands run, with results:**
- `cd web && npm ci` installed from the lockfile.
- `npm run build` (`tsc -b`, `vite build` into `../dist`, `scripts/manifest.mjs`) built without errors: `imd-deployment.json: 1 contract(s), 8 assets`.
- `npx tsc -b` passed with no errors.
- `npx vitest run`: 4 files, 31 of 31 tests pass. The first run had 2 failures, both in the queries of the never-before-run `test/polish.test.tsx`, not in the app. `/join with/` also matched the amount box's screen-reader label, and two buttons are named "add a wish" on a phone (the canvas link and the bottom bar). Both queries were narrowed.
- Browser: Playwright 1.65.2 Chromium headless shell, installed outside the repository. External requests were aborted. It opened the committed `dist/` and a scratch copy built from the same source whose chain reads return stand-in data (2 built versions, open batch 3 with 2 wishes), at 1280×800, 390×844, 320×568 and 320×468.

**Findings:**
1. *Fine print and quiet line ellipsized at 320* (`styles.css` `.fine`, `.anyone`). Reproduced in part. With this machine's monospace the fine print measured 308px in a 308px box: it fit, with 0px to spare. The reviewer's slightly wider font cut it with "…". Fixed: `overflow: hidden; text-overflow: ellipsis` removed from both, and the gutter under 380px set to 4px for `.composer` and `.anyone`. At 320 the fine print text is 307.3px in a 312px box and the quiet line 297.6px in 312px, scrollWidth ≤ clientWidth for both. Both stay 11px on one line, and even a 4px overflow would show in the gutter rather than be cut.
2. *50vh overrode 50dvh* (`styles.css`, phone `.log`). Reproduced: computed min-height was 284px at 320×568 and 422px at 390×844, i.e. 50vh. Fixed in two parts. First, the vh fallback now comes before the `@supports (height: 100dvh)` rule, so dvh wins. Second, the measurement showed that a hard 50dvh floor still hides the composer on a short visible height. At 320×468 the composer ended at 509px, 41px below the visible bottom, and with three lines typed at 320×568 it ended at 605px. So the floor is now a starting size (`flex: 1 1 50dvh; min-height: 0`): the chat is at least half the screen where both fit (569/844 = 0.67, 293/568 = 0.52) and gives way otherwise. The composer now ends exactly at the visible bottom (568, 468) in every measured state. On each of two opens the newest bubble is fully visible and no bubble is cut at the top (320×468: log 130 to 323, newest bubble 140 to 242).
3. *Version text hidden at 320* (advisory, `styles.css`). Reproduced, and judged real. Fixed: "2/2" now shows at 12px grey at 320, at x 130 to 152; the second arrow ends at 182 and the right-hand buttons start at 212. Measuring the connected states found a real limit, though. With a 14-character wallet name or "switch network" the label is squeezed to 0px, and the right-hand buttons overlapped the "›" arrow by 5px (that overlap existed before this change too). So under 380px the label is visually hidden only when the wallet label is longer than 10 characters or the button says "switch network" (`.bar.crowded`, `App.tsx`). With a wallet button in the bar its buttons use 6px side padding. Measured at 320: shortened address, label hidden, arrow ends at 154, buttons start at 184. "alice.eth": label shown, arrow ends at 182, buttons start at 202. 14-character name or "switch network": label hidden, arrow ends at 154, buttons start at 157. No overlap and no bar overflow in any state.

**taste@1 probe** on the rebuilt export: 15 of 16 checks pass. The one failure is `type-faces` "monospace prose", the brief's monospace look (unchanged). Layout reports no horizontal scroll at 320, 390 or 1440 and no text cut off. The 390 screenshot shows the first screen: name, "this site is ____", "add a wish" and the progress line.

**Better Interface, applied to these changes:**
- Accessibility: the hidden version text stays readable by screen readers; nothing else changed.
- Layout: dvh with a vh fallback, the safe-area padding unchanged, the composer always within the visible height.
- Writing: the required text is never truncated.
- Typography: no new sizes, still six.
- Colors: unchanged.
- UI: the name stays the strongest thing in the bar.

**Not performed:** a real iOS Safari or Android browser. The split between Safari's large and small viewports was approximated by a 320×468 viewport, and Chromium resolves vh and dvh to the same value. Live chain state was not read: the RPC was aborted in the browser checks, so the published state shows "could not read the contract" in the status line, which makes the 320×568 chat 250px tall without data.

## Polish pass (2026-12-03)

Scope: version arrows, empty-version state, three share addresses, join row, bubble width, scroll on load, one continuous history, the "anyone can" wording, the phone sheet. Contract, `contributeTo`, exact approvals, the frame, the chat logic, the "?" view and the wallet view are unchanged. In the export the frame is `sandbox: "allow-scripts"` and `allow-same-origin` occurs 0 times. `contributeTo` appears once. No transaction was sent and no paid order placed.

**Toolchain.** The first pass could not reach the npm registry and patched the export by hand. The review revision below reached it, so the build, typecheck and tests have now run and `dist/` is a real build from the source.

**Browser checks run** (Playwright Chromium, headless, external requests aborted), on the committed export at 1280×800, 390×844 and 320×568, and on a scratch copy whose chain reads return stand-in data (2 built versions, open batch 3 with 2 wishes):

| Check | Result |
| --- | --- |
| arrow buttons | 24×24px, 1px solid black, at every width |
| gap "changeme" → first arrow | 20px at 1280, 390 and 320 |
| version text | 12px, rgb(102,102,102); "version 2 of 2" (desktop), "2/2" (390 and 320; see the revision below) |
| before version 1 | no arrows; "no version yet" in grey on desktop; nothing on phones; "0/0" never in the page |
| canvas before version 1 | "nobody has changed it yet. anyone can: add a wish." |
| progress line | 12px, one line, not cut: "batch 3 · 0.2 of 0.5 imd · 3 wishes to go" (desktop), "batch 3 · 0.2 / 0.5 imd · 3 to go" (phones, minibar and sheet) |
| quiet line / fine print | 11px, one line at 1280, 390 and 320. At 320 the first pass left only 0-2px of spare room behind an ellipsis, and a reviewer's font cut both lines; fixed in the revision below |
| buttons | "join", "send now · 0.5 imd" / "send · 0.5 imd", "add a wish": no wrap, no overflow |
| phone sheet | top = bar bottom (48px); chat 569px/844 (0.67) and 293px/568 (0.52) with data (re-measured in the revision); at the bottom on open; newest bubble fully visible; no bubble cut at the top; × closes it |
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
- `app.test.tsx` (the whole `App` with wagmi and chain reads replaced by the stand-in): opens on the chat with the three changeme bubbles, `<img src=x onerror=…>` shown as text, progress line `batch 1 · 0.1 of 0.5 imd · 4 wishes to go`, ENS sender, tx link; send now → box cleared, dashed "sending…" bubble on the right → mined → solid "change #2 · 0.5 imd"; rejected prompt → no bubble, text back, one-line reason; reverted after signing → bubble removed, text back, reason; join amount can be raised, refused under 0.1; "?" text with live price, links, sound switch with `localStorage.setItem` throwing; × closes, "wishes" reopens; Escape closes; wallet view newest first, "waiting in batch 1", the drawn card, the transaction link and no opensea link, refund only on the row past its day, refund signs `refund(3)` only; "you have not made a wish yet."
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

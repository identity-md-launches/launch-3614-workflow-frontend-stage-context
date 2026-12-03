# changeme site: validation record

Worker validation for the frontend stage, against deployment `691e661e-c8f4-4848-b591-ffdbfd659153` (chain 1, Changeme `0x23356e4960e00314949049ecf4651bd284294639`, source commit `e39e30dbcdb197dea7d43357eef35eeb94a332a8`). Everything below was run on the worker on 2026-12-03 against the final source; nothing was signed or broadcast.

## Scope and assumptions
- One page: bar, wish panel, framed site / empty canvas, connect sheet. Export in `dist/`, relative base, served under a `/preview/` subpath for the browser checks.
- ABI: `docs/abi/Changeme.json` at the pinned commit; canonical keccak (compact JSON, keys sorted) = `0e1b88fb27b0c0f587d8e4218a713b20cc2f3e185ae2d7f0bf94afa5b5ca5aa7`, equal to the handoff. Checked again on every build by `web/scripts/manifest.mjs`.
- Live chain read (worker RPC; public equivalent `https://ethereum-rpc.publicnode.com`): code at the address is 24,457 bytes (matches the handoff note); `name()` changeme, `symbol()` CHANGE, `openRound()` 1, `versionCount()` 0, `head()` Open, Intake `priceOf(job.open@job-1 / job.continue@job-1, IMD)` = 0.5 IMD each; the ENS resolver of `made-by-chat.identitymd.eth` reverts `contenthash`, so the page shows the empty canvas "this site is ____".
- Calls follow the README's Final public ABI: the wish uses `contributeTo(wish, amount, maxPrice=live price, openRound, round.wishCount, [])` (README: "the call the site uses"), after an exact `approve(changeme, amount)` on IMD only when the allowance is short. `fundShortfall` approves the exact shortfall, `retry` the exact live price.
- No swap, pool or Permit2 flow exists in this launch (evm_contracts, no token/pool); the Uniswap addresses in `network` are copied into the manifest unchanged and not used.
- The brief asks for a root `DESIGN.md`; the write scope is `web/**`, `dist/**`, `docs/**`, so it is `docs/DESIGN.md`.
- "Open in Rabby" is not offered: the wallet-connectors reference names a `go.rabby.io/mobile/` link form but does not give it, and no Rabby link was guessed.

## Commands and results
| Command | Result |
| --- | --- |
| `npm run build` (`tsc -b`, `vite build`, `scripts/manifest.mjs`) | passed; 8 assets, ~787 KiB total export |
| `npm run typecheck` (inside build) | passed, 0 errors |
| `npm test` (vitest, `web/test/*.test.ts(x)`) | 17/17 passed |
| Browser walkthrough (Playwright Chromium, script kept in the worker's scratch area, not delivered) | 22/22 passed |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 15/16 passed (see below) |

### Unit and interaction tests (`web/test/`)
Wish admission rules (charset, lowercase, 140 limit, letter/digit), live-price choice per head mode, ENSIP-7 contenthash decoding, which secondary calls are offered (shortfall + retire on a sealed short batch, dispatch for a funded batch, none during a fresh build, skip + retry after a day, prove for an unproven version, refund only to the payer after the deadline), receipt reporting from encoded `ReceiptMinted`/`RoundSent` logs and the "confirmed but no change" case, error naming (rejection, `BatchChanged`). Panel: live progress and "to go" copy, wishes rendered as text (an `<img onerror>` wish stays text), cancelled label and `#id`, live character count and refusal message, "send now" pays the full price and "join" the typed amount, under-0.1 disabled, disconnected opens connect instead of sending, wrong chain and missing price disable sending, offers call their handler, receipt links render.

### Browser walkthrough (export served at `/preview/`, live public RPC reads)
At 320×844, 390×844 and 1440×900: no horizontal scroll and no panel element past the viewport; live state "0 / 0.5 imd in batch 1 · 0 wishes" rendered from chain; the send button's bottom edge within the first screen (578px at 390); no console errors. With a mock EIP-6963 wallet on chain 5: the sheet lists "test wallet" and "coinbase wallet" (no "injected"); Escape closes it; after connecting, one "switch to ethereum" control and sending disabled; clicking it got 4902, then `wallet_addEthereumChain` with params byte-identical to `network.json`'s `walletAddChain`, then a switch; the bar shows `0x1111…1111`; uppercase/markup in the wish is explained; "join the batch" sent exactly `approve(0x23356e…4639, 100000000000000000)` to IMD `0xd34a…63b7`. The test then reported that fake approval as mined: the page re-read the real allowance (0) and said "the approval did not take effect, so nothing else was sent", i.e. it reports chain state, not the simulation. Screenshots were inspected (390 first screen: bar, canvas, batch progress, wish box, both send controls).

### taste@1 probe
15/16. `render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, glyphs, slogans, repetition, copy-budget, chrome, motion, share` pass. `type-faces` fails only on "monospace prose": the brief mandates "system monospace" for the whole bar and panel, so this is a brief override, not fixed. Families 1, weights 2.

## Better Interface review (six domains)
| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked (source + browser) | native buttons/links/form controls; labels on textarea and amount (`Panel.tsx`), `aria-describedby` helpers, `aria-invalid`; `role=status` live region for transaction progress; progressbar with values; dialog with `aria-modal`, focus moved into the sheet, Escape and backdrop close, focus returned to the opener; `:focus-visible` 2px ring; 44px targets (probe `targets` pass); reduced motion disables transitions. |
| Layout | Checked (browser) | main action under batch progress on first phone screen; bottom sheet <640px leaves the framed site visible; no horizontal scroll at 320/390/1440; long wishes/addresses wrap (`overflow-wrap: anywhere`). |
| Writing | Checked | verb buttons ("send now", "join the batch", "pay the gap", "skip, then send", "refund"); errors say what to do next (`receipts.ts` `errorText`); each secondary call has one sentence of consequence (no NFT, pays the whole price, cancels the wish). |
| Typography | Checked (probe) | 4 sizes, 2 weights, display headline heaviest; tabular numbers on amounts; inputs 16px. |
| Colors | Checked (probe contrast pass) | one accent; error not conveyed by color alone (message text + `aria-invalid`); cancelled wishes have a text label. |
| UI | Checked | flat surfaces, square 2px borders, all button states; no shadows; motion limited to 120ms background-color. |

### Findings and fixes
1. MEDIUM, `web/src/App.tsx` (send): the approval never reached the wallet after a chain switch because `useWalletClient` data was not ready; the click did nothing visible. Fixed by fetching the wallet client at send time (`getWalletClient`, line ~88) and by reporting wrong-chain sends; rechecked in the browser (approval call observed).
2. MEDIUM, copy budget: 73 words of prose on the 390 first screen (bar 60). Shortened the "to go" line, the amount helper and the canvas line and removed a redundant disconnected hint (`Panel.tsx`, `App.tsx`); probe now passes.
3. LOW, eyebrows (probe): the panel's primary button at 1440 and the bar brand at 390 sat within 40px above the canvas headline. Moved the canvas text to the bottom-left on wide screens and gave it 48px top padding on phones (`styles.css` `.canvas`); probe passes.
4. LOW (brief override), monospace prose: kept, the brief requires system monospace.

## Not performed / untested live behaviour
- No transaction was signed or broadcast (no wallet, no funds, none authorized). Contribute, dispatch, fundShortfall, proveJobOnly + dispatch, retry, skip + dispatch and refund are exercised only by unit tests, the mock-wallet approval path and source review. Their real receipts, events and revert reasons on mainnet are untested.
- Before round one no version exists: the version navigator, job API lookups (`api.imd.fun/jobs/{jobId}` `site.cid`, `project.head`), result-document fetch and hash check, and the iframe of a real CID were not exercised against real data. The job API field names come from the protocol docs' examples and are read defensively.
- ENS: the resolver currently reverts `contenthash`; decoding is unit-tested with the ENSIP-7 example only.
- WebKit/Safari, physical phones, wallet in-app browsers, Coinbase Smart Wallet popups, screen readers and native 200% zoom were not tested.
- Gas: the README measures the largest proof at ~10.4M gas and proof + dispatch at ~22.2M; the page always sends `proveJobOnly` then a separate `dispatch`. The page sets no gas limit. The `gasleft()`-sensitive path is the Intake callback, which the page never calls.

## Completion
Complete for the stated scope, with the live-chain limitations above.

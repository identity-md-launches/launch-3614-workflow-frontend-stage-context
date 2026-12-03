# changeme web

The one-page site for **changeme** (ERC-721 `CHANGE` on Ethereum mainnet, `0x23356e4960e00314949049ecf4651bd284294639`). The site the swarm last built (the ENS name `made-by-chat.identitymd.eth`) fills the screen in a frame sandboxed with `allow-scripts` only. On top: a 48px bar (`changeme` · version arrows · `?` · `wishes` · wallet) and a side panel that is a chat of every wish, with the wish box at the bottom. On phones the chat is a bottom sheet opened from a `wish` bar. Design: [`../DESIGN.md`](../DESIGN.md). Validation: [`../docs/VALIDATION.md`](../docs/VALIDATION.md).

## Install, preview, rebuild

```sh
cd web
npm ci                 # installs exactly what package-lock.json pins
npm test               # vitest: contract rules, send flow on a local stand-in, the whole app with a fake wallet
npm run typecheck      # tsc -b
npm run build          # typecheck, vite build into ../dist, then scripts/manifest.mjs
npm run preview        # serves ../dist at http://localhost:4173
```

`npm run build` empties and rewrites `../dist`. `scripts/manifest.mjs` then copies `docs/abi/Changeme.json` into `dist/abi/`, checks its canonical keccak against the handoff's `abiHash`, and writes `dist/imd-deployment.json` (contract, chain, public RPCs, every asset's SHA-256). Rebuild after any source change and commit `dist/` with the source; the publisher serves the committed export and does not rebuild. Asset URLs are relative (`base: "./"`), so the export works at an IPFS gateway subpath or an ENS name.

`npm run dev` needs `imd-deployment.json` and `abi/` from a built `dist/` copied into `web/public/`; the production export is the tested path.

## How it works

- `src/config.ts` loads `imd-deployment.json` (no address, chain id or ABI is repeated in source) and holds the few constants that are not deployment data: Intake address and action ids (compiled into the contract, used only to read the live price), job API, IPFS gateway, ENS name and explorer URL prefix.
- `src/chain.ts` reads the contract every 15 seconds while the tab is visible (`App.tsx`), ENS primary names of senders, the minting transaction of every change from `ReceiptMinted` logs, and `tokenURI` for the wallet view.
- `src/send.ts` is the only write path: approve exactly the amount when the allowance is short, then (after an approval) let the caller re-read the batch and stop or refresh the call, then simulate, sign, wait and read the outcome from the receipt's events. The page never asks for a message or typed-data signature, and its only contract writes are `approve`, `contributeTo` and, in the wallet view, `refund`. Keeper calls (`dispatch`, `fundShortfall`, `skip`, `retry`, `proveJobOnly`) are not offered; `contributeTo` sends a full batch itself.
- Wishes are sent with `contributeTo(wish, amount, livePrice, openRound, wishCount, [])`, bound to the batch the visitor saw.
- `src/sound.ts`: two Web Audio pops (no files), only after a click, switchable in "?", preference in `localStorage` with an in-memory fallback.
- Wallets: EIP-6963 extensions, "open in" links for MetaMask, Coinbase Wallet and Phantom on phones, Coinbase Smart Wallet (`src/ConnectSheet.tsx`). No relay or project id.

## Address

The link preview uses `https://changeme.imd.site/`: `og:image` (`…/og.png`), `og:url` and the canonical link. `twitter:image` and every address the code uses are unchanged.

**How the export was made.** The 2026-12-04 review revision could not reach the npm registry. It applied its changes to the source and the same changes by hand to `dist/assets/index-*.js` and `index-*.css`, then refreshed the hashes in `dist/imd-deployment.json`. It did not run `npm run build`, `tsc -b` or `vitest`; see `docs/VALIDATION.md`. The next `npm ci && npm run build` regenerates `dist/` from the source.

## Checks on the published build

See `docs/VALIDATION.md` for commands and results. In short, the committed `dist/` was opened at 1280, 390 and 320 pixels wide:

- **1280:** the wish box and both buttons are visible without scrolling; the name reads "changeme"; nothing scrolls sideways; wish 1 of batch 1 ("fill in the blank with one word. leave room for the next person.", from `pegzeus.eth`, "change #1 · 0.1 imd") shows as a bubble read from the live contract.
- **390:** the sheet starts closed (one bar: progress line and `wish`). After tapping `wish`, the wish box and both buttons are visible without scrolling; the name reads "changeme"; nothing scrolls sideways; wish 1 of batch 1 shows as a bubble read from the live contract. The wrong-network button is fully visible.
- **320:** as at 390; the two button labels wrap to two lines. The wrong-network button is fully visible.

# changeme web

The one-page site for **changeme** (Changeme ERC-721 `CHANGE` on Ethereum mainnet, `0x23356e4960e00314949049ecf4651bd284294639`). The site the swarm last built fills the viewport in a scripts-only sandboxed iframe; on top sit a 48px bar (wallet) and a collapsible wish panel (a bottom sheet under 640px).

## Configuration

There is one runtime configuration: `dist/imd-deployment.json`. The app fetches it on load (`src/config.ts` → `loadDeployment`) and takes from it the chain id, the contract address, the ABI path (`abi/Changeme.json`), the vetted `network` block (public RPC URLs, explorer, IMD as `network.pairToken`) and `walletAddChain`. No address, chain id or ABI is duplicated in the source.

`src/config.ts` also holds the few values that are not deployment data: the Intake address and action ids (compiled into the contract source, used only to read `priceOf`), the job API, IPFS gateway, ENS name and registry, the deployment block, and the brief's extra browser RPC (`mainnet.gateway.tenderly.co`, tried after `network.rpcUrls[0]`). No keys, private RPCs or WalletConnect project id.

Wallets: EIP-6963 browser extensions, "open in" links for MetaMask, Coinbase Wallet and Phantom on phones, and Coinbase Smart Wallet (`src/ConnectSheet.tsx`, `src/open-in.ts`). Wrong chain shows one "switch to ethereum" control: `wallet_switchEthereumChain`, then `wallet_addEthereumChain` with `walletAddChain` on 4902.

## Install, build, preview

```sh
cd web
npm ci                 # installs from package-lock.json
npm run build          # tsc typecheck, vite build into ../dist, then scripts/manifest.mjs
npm test               # vitest: rules, receipt reporting, panel interactions
npm run preview        # serves ../dist locally
```

`scripts/manifest.mjs` runs after every build: it copies `docs/abi/Changeme.json` to `dist/abi/`, checks its canonical keccak (sorted-key compact JSON) against the handoff's `abiHash`, and writes `dist/imd-deployment.json` from the handoff (`.imd/reads/` when present, else the copies in `web/deployment/`) with the SHA-256 of every other exported file. Rebuild whenever anything in `dist/` changes and commit `dist/` with the source.

`npm run dev` needs a built `dist/` copy of `imd-deployment.json` and `abi/` in `web/public/` to run against; the production export is the tested path.

## Validation

See `docs/VALIDATION.md` for what was run and what remains untested on the live chain, and `docs/DESIGN.md` for the design system.

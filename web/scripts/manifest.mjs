// Runs after `vite build`: copies the implementation-derived ABI into the export, checks its
// canonical keccak against the deployment handoff, and writes dist/imd-deployment.json last, listing
// every other exported file with its SHA-256. Inputs: ../.imd/reads/{deployment,network}.json when
// present (the worker's pinned handoff), else the committed copies in web/deployment/.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { keccak256, toBytes } from "viem";

const root = resolve(import.meta.dirname, "..", "..");
const dist = join(root, "dist");
const pick = (name) => [join(root, ".imd", "reads", name), join(root, "web", "deployment", name)].find(existsSync);
const handoff = JSON.parse(readFileSync(pick("deployment.json"), "utf8"));
const netPath = pick("network.json");
const net = netPath ? JSON.parse(readFileSync(netPath, "utf8")) : null;

const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;
const canonicalKeccak = (abi) => keccak256(toBytes(JSON.stringify(sortKeys(abi)))).slice(2);

mkdirSync(join(dist, "abi"), { recursive: true });
const contracts = handoff.contracts.map((c) => {
  const src = join(root, "docs", "abi", `${c.name}.json`);
  const abi = JSON.parse(readFileSync(src, "utf8"));
  if (!Array.isArray(abi)) throw new Error(`${src} is not a raw ABI array`);
  const h = canonicalKeccak(abi);
  if (h !== c.abiHash) throw new Error(`${c.name}: ABI hash ${h} does not match handoff ${c.abiHash}`);
  copyFileSync(src, join(dist, "abi", `${c.name}.json`));
  return { name: c.name, address: c.address, abiHash: c.abiHash, abiPath: `abi/${c.name}.json` };
});

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const assets = walk(dist)
  .map((p) => relative(dist, p).split(sep).join("/"))
  .filter((p) => p !== "imd-deployment.json")
  .sort()
  .map((path) => ({ path, sha256: createHash("sha256").update(readFileSync(join(dist, path))).digest("hex") }));
if (!assets.some((a) => a.path === "index.html")) throw new Error("index.html missing from export");
if (assets.length > 128) throw new Error(`${assets.length} assets exceed 128`);
let total = 0;
for (const a of assets) { const s = statSync(join(dist, a.path)).size; total += s; if (s > 8 * 1024 * 1024) throw new Error(`${a.path} exceeds 8 MiB`); }

const manifest = {
  version: 1,
  launchId: handoff.launchId,
  chainId: handoff.chainId,
  sourceCommit: handoff.sourceCommit,
  attestationHash: handoff.attestationHash,
  contracts,
  assets,
  ...(handoff.poolKey ? { poolKey: handoff.poolKey } : {}),
  ...(net?.network ? { network: net.network } : {}),
  ...(net?.walletAddChain ? { walletAddChain: net.walletAddChain } : {}),
};
writeFileSync(join(dist, "imd-deployment.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`imd-deployment.json: ${contracts.length} contract(s), ${assets.length} assets, ${(total / 1024).toFixed(1)} KiB`);

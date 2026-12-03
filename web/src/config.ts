/**
 * The site's one configuration. Everything chain-specific comes from ./imd-deployment.json, the
 * same file the publisher checks (launch, chain, contract address, ABI path and hash, the vetted
 * network block). Nothing here repeats an address, chain id or ABI from that file.
 *
 * The constants below are not deployment values: the two Intake facts are compiled into the
 * contract source (src/protocol/IntakeBinding.sol), and the URLs are the public services the brief
 * names. No key, private RPC or project id appears anywhere in the bundle.
 */
import { createConfig, fallback, http } from "wagmi";
import { coinbaseWallet, injected } from "wagmi/connectors";
import { defineChain, type Abi, type Address, type Chain } from "viem";
import { mainnet } from "viem/chains";

export type Network = {
  chainId: number;
  name: string;
  testnet: boolean;
  rpcUrls: string[];
  explorer: string;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  pairToken: { address: Address; symbol: string; name: string; decimals: number };
  uniswapV4?: Record<string, string>;
};
export type WalletAddChain = {
  chainId: string;
  chainName: string;
  rpcUrls: string[];
  nativeCurrency: { name: string; symbol: string; decimals: number };
  blockExplorerUrls: string[];
};
export type DeploymentManifest = {
  version: 1;
  launchId: string;
  chainId: number;
  sourceCommit: string;
  attestationHash: string;
  contracts: { name: string; address: Address; abiHash: string; abiPath: string }[];
  assets: { path: string; sha256: string }[];
  network: Network;
  walletAddChain?: WalletAddChain;
};

export type Deployment = {
  manifest: DeploymentManifest;
  chain: Chain;
  changeme: { address: Address; abi: Abi; abiHash: string };
  imd: Network["pairToken"];
  network: Network;
  walletAddChain: WalletAddChain;
  readRpcs: string[];
};

export const SITE_NAME = "changeme";
export const SITE_DESCRIPTION = "a site that rebuilds itself from your wishes. send a wish with imd and the swarm builds the next version.";
/** The deployment block from the handoff, so event scans start where the contract does. */
export const DEPLOYMENT_BLOCK = 26547643n;
/** Fixed in the contract source (IntakeBinding.INTAKE); used only to read the live job price. */
export const INTAKE_ADDRESS: Address = "0xa43e6F75ee006411F79Ac1C84120606C2330DE82";
/** Intake action ids: right-zero-padded ASCII, not hashes (IntakeBinding.JOB_OPEN / JOB_CONTINUE). */
export const JOB_OPEN = "0x6a6f622e6f70656e406a6f622d31000000000000000000000000000000000000" as const;
export const JOB_CONTINUE = "0x6a6f622e636f6e74696e7565406a6f622d310000000000000000000000000000" as const;
export const JOB_API = "https://api.imd.fun/jobs/";
export const IPFS_GATEWAY = "https://imd-ipfs.xyz/ipfs/";
export const ENS_NAME = "made-by-chat.identitymd.eth";
/** ENS registry, the same address wherever ENS runs (docs.ens.domains/registry/ens). */
export const ENS_REGISTRY: Address = "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e";
/** The brief's browser RPC order: publicnode first, then Tenderly's public gateway. */
export const BRIEF_RPC_FALLBACK = "https://mainnet.gateway.tenderly.co";
export const DAY = 86400n;
/** Where "see the job" and "how this was built" open. */
export const EXPLORER_JOBS = "https://explorer.imd.fun/jobs/";
export const BUILT_BY_JOB = "04b0df4c-a8da-430a-94d0-8fdc0d8f9bcd";
export const OPENSEA_ASSET = "https://opensea.io/assets/ethereum/";

export const intakeAbi = [
  { type: "function", name: "priceOf", stateMutability: "view",
    inputs: [{ name: "action", type: "bytes32" }, { name: "asset", type: "address" }], outputs: [{ name: "amount", type: "uint256" }] },
] as const;
export const erc20Abi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "event", name: "Approval", inputs: [{ name: "owner", type: "address", indexed: true }, { name: "spender", type: "address", indexed: true }, { name: "value", type: "uint256", indexed: false }] },
] as const;
export const resolverAbi = [
  { type: "function", name: "contenthash", stateMutability: "view", inputs: [{ name: "node", type: "bytes32" }], outputs: [{ type: "bytes" }] },
] as const;
export const registryAbi = [
  { type: "function", name: "resolver", stateMutability: "view", inputs: [{ name: "node", type: "bytes32" }], outputs: [{ type: "address" }] },
] as const;

/** Load the runtime deployment configuration and the ABI it points to. */
export async function loadDeployment(base = "./"): Promise<Deployment> {
  const res = await fetch(`${base}imd-deployment.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`imd-deployment.json answered ${res.status}`);
  const manifest = (await res.json()) as DeploymentManifest;
  const entry = manifest.contracts.find((c) => c.name === "Changeme");
  if (!entry) throw new Error("imd-deployment.json has no Changeme contract");
  if (/^(https?:|\/|.*\.\.)/.test(entry.abiPath)) throw new Error("abiPath must be relative to the site");
  const abiRes = await fetch(`${base}${entry.abiPath}`);
  if (!abiRes.ok) throw new Error(`${entry.abiPath} answered ${abiRes.status}`);
  const abi = (await abiRes.json()) as Abi;
  const network = manifest.network;
  if (network.chainId !== manifest.chainId) throw new Error("network block and chainId disagree");
  const readRpcs = [network.rpcUrls[0], BRIEF_RPC_FALLBACK, ...network.rpcUrls.slice(1)].filter((u, i, a) => u && a.indexOf(u) === i);
  const chain = defineChain({
    id: manifest.chainId,
    name: network.name,
    nativeCurrency: network.nativeCurrency,
    rpcUrls: { default: { http: readRpcs } },
    blockExplorers: { default: { name: "explorer", url: network.explorer } },
    testnet: network.testnet,
    // ENS reverse names for chat senders: the universal resolver viem ships for mainnet.
    ...(manifest.chainId === 1 ? { contracts: mainnet.contracts } : {}),
  });
  const walletAddChain: WalletAddChain = manifest.walletAddChain ?? {
    chainId: `0x${manifest.chainId.toString(16)}`,
    chainName: network.name,
    rpcUrls: network.rpcUrls,
    nativeCurrency: network.nativeCurrency,
    blockExplorerUrls: [network.explorer],
  };
  return { manifest, chain, changeme: { address: entry.address, abi, abiHash: entry.abiHash }, imd: network.pairToken, network, walletAddChain, readRpcs };
}

export function makeWagmiConfig(d: Deployment) {
  return createConfig({
    chains: [d.chain],
    multiInjectedProviderDiscovery: true,
    connectors: [injected(), coinbaseWallet({ appName: SITE_NAME })],
    transports: { [d.chain.id]: fallback(d.readRpcs.map((u) => http(u, { batch: true }))) },
  });
}

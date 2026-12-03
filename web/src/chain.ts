/** Reads: everything the page shows comes from the contract, the Intake quote, ENS or the job API. */
import { keccak256, namehash, parseAbiItem, type PublicClient } from "viem";
import type { Deployment } from "./config";
import { DEPLOYMENT_BLOCK, ENS_NAME, ENS_REGISTRY, INTAKE_ADDRESS, JOB_API, JOB_CONTINUE, JOB_OPEN, intakeAbi, registryAbi, resolverAbi } from "./config";
import { livePrice, decodeContenthash, jobSiteCid, jobProjectHead, type AttemptView, type RoundView, type Snapshot, type VersionView, type Wish } from "./logic";



const HISTORY_ROUNDS = 40n;

export async function readSnapshot(client: PublicClient, d: Deployment): Promise<Snapshot> {
  const c = { address: d.changeme.address, abi: d.changeme.abi } as const;
  const r = <T,>(functionName: string, args: unknown[] = []) => client.readContract({ ...c, functionName, args } as any) as Promise<T>;
  const price = (action: `0x${string}`) =>
    client.readContract({ address: INTAKE_ADDRESS, abi: intakeAbi, functionName: "priceOf", args: [action, d.imd.address] }).catch(() => null);
  const [block, openRound, nextRound, versionCount, activeAttempt, recoveringRound, newestCandidate, headAttempt, headRaw, open, cont] = await Promise.all([
    client.getBlock(), r<bigint>("openRound"), r<bigint>("nextRound"), r<bigint>("versionCount"), r<bigint>("activeAttempt"),
    r<bigint>("recoveringRound"), r<bigint>("newestCandidate"), r<bigint>("headAttempt"), r<readonly [number, string]>("head"),
    price(JOB_OPEN), price(JOB_CONTINUE),
  ]);
  const head = { mode: Number(headRaw[0]), parentJobId: headRaw[1] };
  const from = openRound > HISTORY_ROUNDS ? openRound - HISTORY_ROUNDS + 1n : 1n;
  const roundIds: bigint[] = [];
  for (let i = openRound; i >= from; i--) roundIds.push(i);
  const rounds: RoundView[] = await Promise.all(roundIds.map(async (id) => {
    const [rd, avail, rw] = await Promise.all([r<any>("round", [id]), r<bigint>("availableFunding", [id]), r<readonly [readonly bigint[], readonly string[]]>("roundWishes", [id])]);
    const wishes: Wish[] = await Promise.all(rw[0].map(async (tokenId, i) => {
      const [credit, receipt] = await Promise.all([r<readonly [bigint, bigint, boolean]>("creditOf", [tokenId]), r<any>("receiptOf", [tokenId])]);
      return { tokenId, wish: rw[1][i], remaining: credit[0], refundableAt: credit[1], cancelled: credit[2], contributor: receipt.contributor, paid: BigInt(receipt.paid), roundId: id };
    }));
    return { id, state: Number(rd.state), wishCount: Number(rd.wishCount), attemptCount: Number(rd.attemptCount), lastAttempt: BigInt(rd.lastAttempt),
      version: BigInt(rd.version), contributed: BigInt(rd.contributed), available: avail, wishes };
  }));
  const versions: VersionView[] = [];
  const vIds: bigint[] = [];
  for (let v = 1n; v <= versionCount; v++) vIds.push(v);
  for (const [i, v] of (await Promise.all(vIds.map((v) => r<readonly [bigint, bigint, string, string, string]>("version", [v])))).entries())
    versions.push({ v: vIds[i], roundId: v[0], attemptId: v[1], resultHash: v[3], jobId: v[4] });
  const attempts: Record<string, AttemptView> = {};
  const aIds = [...new Set([activeAttempt, newestCandidate, headAttempt, ...rounds.filter((x) => x.state === 1).map((x) => x.lastAttempt)].filter((x) => x > 0n))];
  await Promise.all(aIds.map(async (id) => {
    const a = await r<any>("attempt", [id]);
    attempts[id.toString()] = { id, round: BigInt(a.round), status: Number(a.status), sentAt: BigInt(a.sentAt), settledAt: BigInt(a.settledAt), resultHash: a.resultHash, jobId: a.jobId, parentJobId: a.parentJobId };
  }));
  return { now: block.timestamp, openRound, nextRound, versionCount, activeAttempt, recoveringRound, newestCandidate, headAttempt, head,
    prices: { open, cont }, price: livePrice(head.mode, versionCount, open, cont), rounds, versions, attempts };
}

/** The current site CID from the ENS contenthash of made-by-chat.identitymd.eth; null when there is no record yet. */
export async function readEnsCid(client: PublicClient): Promise<string | null> {
  const node = namehash(ENS_NAME);
  const resolver = await client.readContract({ address: ENS_REGISTRY, abi: registryAbi, functionName: "resolver", args: [node] });
  if (/^0x0+$/.test(resolver)) return null;
  const hash = await client.readContract({ address: resolver, abi: resolverAbi, functionName: "contenthash", args: [node] }).catch(() => null);
  return decodeContenthash(hash);
}

export async function fetchJob(jobId: string): Promise<any> {
  if (!/^[0-9a-f-]{36}$/.test(jobId)) throw new Error("not a job id");
  const res = await fetch(`${JOB_API}${jobId}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`job api answered ${res.status}`);
  return res.json();
}
export const jobCid = async (jobId: string) => jobSiteCid(await fetchJob(jobId));
export const projectHead = async (jobId: string) => jobProjectHead(await fetchJob(jobId));

/** The result URI the Intake reported for a version, from RoundBuilt (a prefix when uriLength is longer). */
export async function readResultUri(client: PublicClient, d: Deployment, version: bigint): Promise<{ uri: string; complete: boolean } | null> {
  const ev = parseAbiItem("event RoundBuilt(uint256 indexed round, uint256 indexed attemptId, uint256 indexed version, bytes32 requestId, bytes32 resultHash, string uri, uint256 uriLength)");
  const logs = await client.getLogs({ address: d.changeme.address, event: ev, args: { version }, fromBlock: DEPLOYMENT_BLOCK, toBlock: "latest" });
  const l = logs[logs.length - 1];
  if (!l) return null;
  return { uri: l.args.uri ?? "", complete: BigInt((l.args.uri ?? "").length) >= (l.args.uriLength ?? 0n) };
}

/** Fetch a result document and check its keccak256 against the attempt's resultHash. */
export async function fetchResultDocument(uri: string, resultHash: string): Promise<{ bytes: `0x${string}`; ok: boolean; hash: string }> {
  if (!/^https:\/\//.test(uri)) throw new Error("the result uri is not an https url");
  const res = await fetch(uri);
  if (!res.ok) throw new Error(`result document answered ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const bytes = ("0x" + Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("")) as `0x${string}`;
  const hash = keccak256(bytes);
  return { bytes, ok: hash.toLowerCase() === resultHash.toLowerCase(), hash };
}

/** The transaction that minted each change nft, from ReceiptMinted logs, in ranges public RPCs accept. */
const minted = parseAbiItem("event ReceiptMinted(uint256 indexed tokenId, address indexed contributor, uint256 indexed round, uint256 paid, string wish)");
export async function readMintTxs(client: PublicClient, d: Deployment, from: bigint): Promise<{ txs: Record<string, `0x${string}`>; next: bigint }> {
  const head = await client.getBlockNumber();
  const txs: Record<string, `0x${string}`> = {};
  const STEP = 50_000n;
  for (let a = from; a <= head; a += STEP) {
    const b = a + STEP - 1n > head ? head : a + STEP - 1n;
    const logs = await client.getLogs({ address: d.changeme.address, event: minted, fromBlock: a, toBlock: b });
    for (const l of logs) if (l.args.tokenId !== undefined) txs[l.args.tokenId.toString()] = l.transactionHash;
  }
  return { txs, next: head + 1n };
}

/** ENS primary names for senders; an address without one maps to null. */
export async function readNames(client: PublicClient, addrs: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  await Promise.all(addrs.map(async (a) => {
    try { out[a.toLowerCase()] = (await client.getEnsName({ address: a as `0x${string}` })) ?? null; } catch { out[a.toLowerCase()] = null; }
  }));
  return out;
}

export function readTokenUri(client: PublicClient, d: Deployment, tokenId: bigint): Promise<string | null> {
  return (client.readContract({ address: d.changeme.address, abi: d.changeme.abi, functionName: "tokenURI", args: [tokenId] } as any) as Promise<string>).catch(() => null);
}

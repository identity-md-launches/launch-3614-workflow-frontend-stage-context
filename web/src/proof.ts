/**
 * Recording a build's proof from the site. When the contract's head is a successful build whose job
 * id is not proven yet, anyone may call proveJob(attemptId, resultDocument) with the exact bytes the
 * Intake committed to (keccak256 = the attempt's resultHash) within a day of the settlement. The
 * document's address is in the settlement event (RoundBuilt.uri); it is fetched through the IPFS
 * gateway, hashed before anything else, and only then offered to the contract.
 */
import { keccak256, parseAbiItem, type Address } from "viem";
import { DAY, IPFS_GATEWAY } from "./config";
import { AttemptStatus, HeadMode, type Snapshot } from "./logic";

export type HeadProof = { kind: "needs" | "late"; v: bigint; attemptId: bigint; settledAt: bigint; deadline: bigint; resultHash: string };

/**
 * "needs": the head is a success without a proven job id and the day has not passed (the contract's
 * NeedsProof). "late": the same, but the day has passed and no recovery has started.
 */
export function headProof(s: Snapshot | null): HeadProof | null {
  if (!s || !s.headAttempt) return null;
  const a = s.attempts[s.headAttempt.toString()];
  if (!a || a.status !== AttemptStatus.Succeeded || a.jobId) return null;
  const v = s.versions.find((x) => x.attemptId === a.id)?.v ?? s.rounds.find((r) => r.id === a.round)?.version ?? 0n;
  if (!v) return null;
  const deadline = a.settledAt + DAY;
  const base = { v, attemptId: a.id, settledAt: a.settledAt, deadline, resultHash: a.resultHash };
  if (s.head.mode === HeadMode.NeedsProof) return { kind: "needs", ...base };
  if (s.now >= deadline && s.recoveringRound === 0n && s.activeAttempt === 0n) return { kind: "late", ...base };
  return null;
}

export const needsText = (v: bigint) => `version ${v} is built. record its proof so the next batch can go out (gas only).`;
export const lateText = (v: bigint) => `version ${v}'s proof was not recorded in time. the next build needs a manual retry.`;
export const firstProofText = (v: bigint) => `first record version ${v}'s proof, then your wish goes out.`;
export const MISMATCH = "the result document does not match the hash the contract was given, so nothing was sent.";

/** ipfs://CID/path becomes the gateway URL; an https address is kept; anything else is refused. */
export function gatewayUrl(uri: string): string | null {
  const m = uri.match(/^ipfs:\/\/(?:ipfs\/)?((?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})(?:\/[A-Za-z0-9._~%-]+)*)$/);
  if (m) return `${IPFS_GATEWAY}${m[1]}`;
  return /^https:\/\/[^\s]+$/.test(uri) ? uri : null;
}

export type ProofClient = {
  getBlock(a?: { blockNumber?: bigint }): Promise<{ number: bigint | null; timestamp: bigint }>;
  getLogs(a: any): Promise<any[]>;
};

/**
 * The block mined at `ts` (the attempt's settledAt), found by interpolation then bisection, so the
 * settlement log is read from that one block: public RPCs refuse wide log ranges.
 */
export async function blockAt(client: ProofClient, ts: bigint, spacing = 12n): Promise<bigint> {
  const top = await client.getBlock();
  let hi = top.number ?? 0n, lo = 0n;
  if (top.timestamp <= ts) return hi;
  let guess = hi - (top.timestamp - ts) / spacing;
  for (let i = 0; i < 48 && lo <= hi; i++) {
    if (guess < lo || guess > hi) guess = (lo + hi) / 2n;
    const b = await client.getBlock({ blockNumber: guess });
    if (b.timestamp === ts) return guess;
    if (b.timestamp > ts) { hi = guess - 1n; const step = (b.timestamp - ts) / spacing; guess = guess - (step > 0n ? step : 1n); }
    else { lo = guess + 1n; const step = (ts - b.timestamp) / spacing; guess = guess + (step > 0n ? step : 1n); }
  }
  throw new Error("could not find the block of the settlement.");
}

const roundBuilt = parseAbiItem("event RoundBuilt(uint256 indexed round, uint256 indexed attemptId, uint256 indexed version, bytes32 requestId, bytes32 resultHash, string uri, uint256 uriLength)");

/** The result document's address from the settlement event of `attemptId`. */
export async function settlementUri(client: ProofClient, changeme: Address, attemptId: bigint, settledAt: bigint): Promise<string> {
  const block = await blockAt(client, settledAt);
  const logs = await client.getLogs({ address: changeme, event: roundBuilt, args: { attemptId }, fromBlock: block, toBlock: block });
  const l = logs[logs.length - 1];
  if (!l) throw new Error("the settlement event was not found, so nothing was sent.");
  const uri: string = l.args.uri ?? "";
  if (BigInt(uri.length) < (l.args.uriLength ?? 0n)) throw new Error("the settlement event holds only part of the document's address, so the site cannot fetch it.");
  return uri;
}

export const toHex = (buf: Uint8Array) => ("0x" + Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("")) as `0x${string}`;

/** The exact bytes at the settlement address, checked against the committed hash before anything is signed. */
export async function proofDocument(client: ProofClient, changeme: Address, p: HeadProof, get: typeof fetch = (u, i) => fetch(u, i)): Promise<`0x${string}`> {
  const uri = await settlementUri(client, changeme, p.attemptId, p.settledAt);
  const url = gatewayUrl(uri);
  if (!url) throw new Error("the settlement event's document address is not an ipfs or https address, so nothing was sent.");
  const res = await get(url, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`the result document answered ${res.status}, so nothing was sent. try again in a minute.`);
  const bytes = toHex(new Uint8Array(await res.arrayBuffer()));
  if (keccak256(bytes).toLowerCase() !== p.resultHash.toLowerCase()) throw new Error(MISMATCH);
  return bytes;
}

/** "dec 4, 21:46" in the visitor's time. */
export function deadlineText(deadline: bigint): string {
  return new Date(Number(deadline) * 1000).toLocaleString("en-GB", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).toLowerCase();
}

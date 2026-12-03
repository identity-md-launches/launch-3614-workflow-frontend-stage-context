/** A local stand-in for the chain and the wallet: no network, no keys, nothing is sent anywhere. */
import { encodeAbiParameters, encodeEventTopics, type Abi, type Hash } from "viem";
import abiJson from "../../docs/abi/Changeme.json";
import { HeadMode, RoundState, type Snapshot, type Wish } from "../src/logic";

export const abi = abiJson as Abi;
export const CHANGEME = "0x23356e4960e00314949049ecf4651bd284294639" as const;
export const IMD = "0xd34a99bc0f67ae1bbd63c660e6d0b0dd03e263b7" as const;
export const ME = "0x00000000000000000000000000000000000000a1" as const;
export const OTHER = "0xB9Aae5df8205c0393E58782CD437BDeb94f1421d";
export const P = 10n ** 17n;

export const wish = (tokenId: bigint, text: string, contributor: string, over: Partial<Wish> = {}): Wish =>
  ({ tokenId, wish: text, cancelled: false, remaining: P, refundableAt: 0n, contributor, paid: P, roundId: 1n, ...over });

export const snapshot = (wishes: Wish[] = [wish(1n, "fill in the blank with one word. leave room for the next person.", OTHER)], over: Partial<Snapshot> = {}): Snapshot => ({
  now: 1000n, openRound: 1n, nextRound: 1n, versionCount: 0n, activeAttempt: 0n, recoveringRound: 0n, newestCandidate: 0n, headAttempt: 0n,
  head: { mode: HeadMode.Open, parentJobId: "" }, prices: { open: 5n * P, cont: 5n * P }, price: 5n * P,
  rounds: [{ id: 1n, state: RoundState.Open, wishCount: wishes.length, attemptCount: 0, lastAttempt: 0n, version: 0n, contributed: P * BigInt(wishes.length), available: P * BigInt(wishes.filter((w) => !w.cancelled).length), wishes }],
  versions: [], attempts: {}, ...over,
});

export function mintLog(tokenId: bigint, contributor: string, round: bigint, paid: bigint, text: string) {
  const topics = encodeEventTopics({ abi, eventName: "ReceiptMinted", args: { tokenId, contributor: contributor as `0x${string}`, round } } as any);
  const data = encodeAbiParameters([{ type: "uint256" }, { type: "string" }], [paid, text]);
  return { address: CHANGEME, topics, data, blockNumber: 1n, transactionHash: "0x" + "ab".repeat(32), logIndex: 0, blockHash: "0x" + "cd".repeat(32), transactionIndex: 0, removed: false };
}

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
export const deferred = <T,>(): Deferred<T> => { let resolve!: (v: T) => void, reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

/** Records every call; the test decides when blocks land and what the wallet answers. */
export function standIn(opts: { allowance?: bigint; balance?: bigint } = {}) {
  let allowance = opts.allowance ?? 0n;
  // IMD on Ethereum: plenty unless a test sets it (the balance is read before any approval).
  let balance = opts.balance ?? 10n ** 24n;
  const calls: { kind: string; fn?: string; args?: unknown[] }[] = [];
  const receipts: Record<string, Deferred<{ status: "success" | "reverted"; logs: any[] }>> = {};
  let n = 0;
  let walletAnswer: (req: any) => Promise<Hash> = async () => (`0x${(++n).toString(16).padStart(64, "0")}` as Hash);
  const client = {
    async readContract(a: any) { calls.push({ kind: "read", fn: a.functionName, args: a.args }); if (a.functionName === "allowance") return allowance; if (a.functionName === "balanceOf") return balance; throw new Error("unexpected read " + a.functionName); },
    async simulateContract(a: any) { calls.push({ kind: "simulate", fn: a.functionName, args: a.args }); return { request: a }; },
    waitForTransactionReceipt({ hash }: { hash: Hash }) { receipts[hash] ??= deferred(); return receipts[hash].promise; },
  };
  const wallet = {
    async writeContract(req: any) {
      calls.push({ kind: "sign", fn: req.functionName, args: req.args });
      const h = await walletAnswer(req);
      if (req.functionName === "approve") { allowance = req.args[1]; (receipts[h] ??= deferred()).resolve({ status: "success", logs: [] }); }
      return h;
    },
  };
  return {
    client, wallet, calls, receipts,
    land: (h: Hash, logs: any[] = [], status: "success" | "reverted" = "success") => { (receipts[h] ??= deferred()).resolve({ status, logs }); },
    answer: (f: (req: any) => Promise<Hash>) => { walletAnswer = f; },
    get allowance() { return allowance; },
    setBalance: (b: bigint) => { balance = b; },
  };
}

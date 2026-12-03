import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseEventLogs, type Abi } from "viem";
import abiJson from "../../docs/abi/Changeme.json";
import { checkWish, decodeContenthash, livePrice, offers, wishesToGo, fmt, HeadMode, RoundState, AttemptStatus, type Snapshot } from "../src/logic";
import { describeLogs, errorText } from "../src/receipts";
const abi = abiJson as Abi;

describe("wish admission mirrors the contract", () => {
  it("accepts lowercase, digits and basic punctuation up to 140", () => {
    expect(checkWish("make it pink!").ok).toBe(true);
    expect(checkWish("a".repeat(140)).ok).toBe(true);
    expect(checkWish("a".repeat(141)).message).toMatch(/too long/);
    expect(checkWish("Make it pink").message).toMatch(/lowercase/);
    expect(checkWish("<b>hi</b>").ok).toBe(false);
    expect(checkWish("...").message).toMatch(/letter or number/);
    expect(checkWish("").ok).toBe(false);
  });
});

describe("live price", () => {
  it("uses open for an open head, continue otherwise, the higher of both for unknown before any version", () => {
    expect(livePrice(HeadMode.Open, 0n, 5n, 7n)).toBe(5n);
    expect(livePrice(HeadMode.Continue, 1n, 5n, 7n)).toBe(7n);
    expect(livePrice(HeadMode.Unknown, 0n, 9n, 7n)).toBe(9n);
    expect(livePrice(HeadMode.Unknown, 2n, 9n, 7n)).toBe(7n);
    expect(livePrice(HeadMode.Open, 0n, 0n, 7n)).toBeNull();
    expect(livePrice(HeadMode.Open, 0n, null, 7n)).toBeNull();
  });
  it("formats and counts wishes to go", () => {
    expect(fmt(5n * 10n ** 17n)).toBe("0.5");
    expect(fmt(12345678n * 10n ** 12n)).toBe("12.3456");
    expect(wishesToGo(3n * 10n ** 17n)).toBe(3n);
    expect(wishesToGo(25n * 10n ** 16n)).toBe(3n);
  });
});

describe("ENS contenthash", () => {
  it("decodes the ENSIP-7 example and rejects non-ipfs", () => {
    expect(decodeContenthash("0xe3010170122029f2d17be6139079dc48696d1f582a8530eb9805b561eda517e22a892c7e3f1f"))
      .toBe("bafybeibj6lixxzqtsb45ysdjnupvqkufgdvzqbnvmhw2kf7cfkesy7r7d4");
    expect(decodeContenthash("0x")).toBeNull();
    expect(decodeContenthash("0xe5010172002408011220")).toBeNull();
  });
});

const base = (): Snapshot => ({
  now: 1_000_000n, openRound: 2n, nextRound: 1n, versionCount: 0n, activeAttempt: 0n, recoveringRound: 0n, newestCandidate: 0n, headAttempt: 0n,
  head: { mode: HeadMode.Open, parentJobId: "" }, prices: { open: 5n * 10n ** 17n, cont: 5n * 10n ** 17n }, price: 5n * 10n ** 17n,
  rounds: [
    { id: 2n, state: RoundState.Open, wishCount: 0, attemptCount: 0, lastAttempt: 0n, version: 0n, contributed: 0n, available: 0n, wishes: [] },
    { id: 1n, state: RoundState.Open, wishCount: 1, attemptCount: 0, lastAttempt: 0n, version: 0n, contributed: 4n * 10n ** 17n, available: 4n * 10n ** 17n,
      wishes: [{ tokenId: 1n, wish: "hi", cancelled: false, remaining: 4n * 10n ** 17n, refundableAt: 999_000n, contributor: "0xAbC0000000000000000000000000000000000001" , paid: 10n ** 17n, roundId: 1n }] },
  ],
  versions: [], attempts: {},
});

describe("secondary calls are offered only when the contract allows them", () => {
  it("offers the shortfall and retirement on a sealed short batch, and refunds to the payer after a day", () => {
    const o = offers(base(), "0xabc0000000000000000000000000000000000001");
    expect(o.map((x) => x.kind)).toEqual(["fundShortfall", "retire", "refund"]);
    expect(o[0]).toMatchObject({ shortfall: 10n ** 17n });
    expect(offers(base(), "0x0000000000000000000000000000000000000002").map((x) => x.kind)).toEqual(["fundShortfall", "retire"]);
  });
  it("offers dispatch for a funded sealed batch, nothing while a build is active and fresh", () => {
    const s = base(); s.rounds[1].available = 5n * 10n ** 17n;
    expect(offers(s).map((x) => x.kind)).toEqual(["dispatch"]);
    s.activeAttempt = 1n; s.attempts["1"] = { id: 1n, round: 0n, status: AttemptStatus.Pending, sentAt: s.now - 100n, settledAt: 0n, resultHash: "0x", jobId: "", parentJobId: "" };
    expect(offers(s)).toEqual([]);
    s.attempts["1"].sentAt = s.now - 86400n;
    expect(offers(s).map((x) => x.kind)).toEqual(["skip", "retry"]);
  });
  it("offers proof for an unproven version", () => {
    const s = base(); s.openRound = 1n; s.rounds = [s.rounds[0]]; s.rounds[0].id = 1n;
    s.versions = [{ v: 1n, roundId: 1n, attemptId: 3n, resultHash: "0x12", jobId: "" }];
    expect(offers(s).map((x) => x.kind)).toEqual(["prove"]);
  });
});

describe("outcomes come from the receipt's events", () => {
  const log = (eventName: string, args: Record<string, unknown>) => {
    const ev = abi.find((x) => x.type === "event" && x.name === eventName) as any;
    const topics = encodeEventTopics({ abi, eventName, args } as any);
    const data = encodeAbiParameters(ev.inputs.filter((i: any) => !i.indexed), ev.inputs.filter((i: any) => !i.indexed).map((i: any) => args[i.name]));
    return { address: "0x23356e4960e00314949049ecf4651bd284294639", topics, data, blockHash: null, blockNumber: null, logIndex: null, transactionHash: null, transactionIndex: null, removed: false } as any;
  };
  it("reports the minted receipt and a sent batch", () => {
    const logs = parseEventLogs({ abi, logs: [
      log("ReceiptMinted", { tokenId: 7n, contributor: "0x0000000000000000000000000000000000000001", round: 3n, paid: 10n ** 17n, wish: "hi" }),
      log("RoundSent", { round: 3n, attemptId: 2n, requestId: "0x" + "11".repeat(32), continuation: true, parentJobId: "x", price: 5n * 10n ** 17n, sponsor: "0x0000000000000000000000000000000000000000" }),
    ] }) as any;
    const out = describeLogs(logs);
    expect(out.tokenIds).toEqual([7n]);
    expect(out.lines[0]).toMatch(/change #7 minted/);
    expect(out.lines[1]).toMatch(/batch 3 went to the swarm/);
  });
  it("says so when a confirmed transaction changed nothing", () => {
    expect(describeLogs([]).lines[0]).toMatch(/recorded no change/);
  });
  it("names rejections and contract errors", () => {
    expect(errorText({ shortMessage: "User rejected the request." })).toMatch(/declined/);
    expect(errorText({ cause: { data: { errorName: "BatchChanged" } } })).toMatch(/batch changed/);
  });
});

import { progressLine, remainder, roundDivider, wishState } from "../src/logic";
import { readSoundPref, writeSoundPref, pop, POP } from "../src/sound";
describe("chat wording", () => {
  const w = (o: any = {}) => ({ tokenId: 1n, wish: "x", cancelled: false, remaining: 10n ** 17n, refundableAt: 0n, contributor: "0x1", paid: 10n ** 17n, roundId: 1n, ...o });
  const base: any = { now: 0n, openRound: 2n, nextRound: 2n, versionCount: 1n, activeAttempt: 0n, recoveringRound: 0n, newestCandidate: 0n, headAttempt: 0n, head: { mode: 1, parentJobId: "" }, prices: { open: null, cont: null }, price: 5n * 10n ** 17n, versions: [{ v: 1n, roundId: 1n, attemptId: 1n, resultHash: "0x", jobId: "04b0df4c-a8da-430a-94d0-8fdc0d8f9bcd" }], attempts: { "3": { status: 3 } } };
  it("divider lines say what happened to each batch in plain words", () => {
    const r = (o: any) => ({ id: 1n, state: 2, wishCount: 2, attemptCount: 1, lastAttempt: 1n, version: 1n, contributed: 0n, available: 0n, wishes: [w(), w({ tokenId: 2n })], ...o });
    expect(roundDivider(r({}), base)).toMatchObject({ text: "version 1 built · 2 wishes", jobId: "04b0df4c-a8da-430a-94d0-8fdc0d8f9bcd" });
    expect(roundDivider(r({ state: 1, lastAttempt: 3n }), base).text).toBe("batch 1 failed · the swarm refused a wish · its imd is spent");
    expect(roundDivider(r({ state: 3 }), base).text).toBe("batch 1 was skipped · it did not build");
    expect(roundDivider(r({ id: 2n, state: 0 }), base).text).toBe("batch 2 · waiting");
  });
  it("progress line and wish states", () => {
    const s = { ...base, rounds: [{ id: 2n, state: 0, wishes: [], available: 2n * 10n ** 17n }] };
    expect(progressLine(s).text).toBe("batch 2 · 0.2 of 0.5 imd · 3 wishes to go");
    expect(wishState(w({ cancelled: true, remaining: 0n }), undefined).text).toBe("refunded");
    expect(wishState(w(), { state: 2, version: 4n } as any)).toEqual({ text: "built into version 4", version: 4n });
    expect(wishState(w(), { id: 1n, state: 0 } as any).text).toBe("waiting in batch 1");
  });
  it("send now pays what the open batch still needs, never under the 0.1 minimum", () => {
    const P = 10n ** 17n;
    const at = (avail: bigint, price: bigint | null = 5n * P) => remainder({ ...base, price, rounds: [{ id: 2n, state: 0, wishes: [], available: avail }] });
    expect(at(0n)).toBe(5n * P);
    expect(at(P)).toBe(4n * P);
    expect(at(45n * P / 10n)).toBe(P); // 0.05 missing: the contract's minimum entry is 0.1
    expect(at(4n * P)).toBe(P);
    expect(at(P, 6n * P)).toBe(5n * P); // follows the live price
    expect(at(P, null)).toBeNull();
    expect(remainder(null)).toBeNull();
  });
  it("sound: quiet, silent before a click, preference survives missing storage", () => {
    expect(POP.mine.peak).toBeLessThanOrEqual(0.05);
    expect(POP.other.peak).toBeLessThan(POP.mine.peak);
    expect(pop("mine")).toBe(false); // nobody has clicked yet
    const g = globalThis.localStorage; Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    writeSoundPref(false);
    expect(readSoundPref()).toBe(false);
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: g });
  });
});

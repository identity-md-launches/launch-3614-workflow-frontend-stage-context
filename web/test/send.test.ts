import { describe, expect, it } from "vitest";
import { sendCall } from "../src/send";
import { errorText } from "../src/receipts";
import { abi, CHANGEME, IMD, ME, P, mintLog, standIn } from "./stand-in";

const target = { imd: IMD, changeme: { address: CHANGEME, abi } } as const;
const call = (amount: bigint) => ({ functionName: "contributeTo", args: ["make it blue", amount, 5n * P, 1n, 1n, []], approve: amount });

describe("sending through the stand-in", () => {
  it("approves exactly the amount, then signs the wish, and reads the minted change from the receipt", async () => {
    const s = standIn();
    const signed: string[] = [];
    const p = sendCall(s.client, s.wallet, target, ME, call(P), { signed: (h) => signed.push(h) });
    await new Promise((r) => setTimeout(r, 0));
    expect(signed).toHaveLength(1); // the bubble can appear before the block
    s.land(signed[0] as any, [mintLog(2n, ME, 1n, P, "make it blue")]);
    const out = await p;
    expect(s.calls.filter((c) => c.kind === "sign").map((c) => [c.fn, c.args?.[1]])).toEqual([["approve", P], ["contributeTo", P]]);
    expect(s.allowance).toBe(P);
    expect(out.events.find((e) => e.eventName === "ReceiptMinted")?.args.tokenId).toBe(2n);
  });
  it("skips the approval when the allowance already covers it; only two kinds of prompt exist", async () => {
    const s = standIn({ allowance: 5n * P });
    const p = sendCall(s.client, s.wallet, target, ME, call(5n * P), { signed: (h) => s.land(h, []) });
    await p;
    expect(s.calls.filter((c) => c.kind === "sign").map((c) => c.fn)).toEqual(["contributeTo"]);
  });
  it("throws on a reverted receipt and on a rejected prompt, with a plain reason", async () => {
    const s = standIn({ allowance: P });
    await expect(sendCall(s.client, s.wallet, target, ME, call(P), { signed: (h) => s.land(h, [], "reverted") })).rejects.toThrow(/reverted/);
    s.answer(async () => { throw Object.assign(new Error("User rejected the request."), { code: 4001 }); });
    const e = await sendCall(s.client, s.wallet, target, ME, call(P)).catch((x) => x);
    expect(errorText(e)).toBe("you declined in your wallet. nothing was sent.");
  });
  it("refund is one signed call with no approval", async () => {
    const s = standIn();
    await sendCall(s.client, s.wallet, target, ME, { functionName: "refund", args: [3n] }, { signed: (h) => s.land(h, []) });
    expect(s.calls.filter((c) => c.kind === "sign").map((c) => [c.fn, c.args])).toEqual([["refund", [3n]]]);
  });
});

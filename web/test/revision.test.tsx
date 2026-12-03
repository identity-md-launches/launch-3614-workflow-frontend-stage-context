/**
 * Revision findings, on the local stand-in (no network, nothing sent):
 * - a price drop while the approval prompt is open stops before the contributeTo prompt and shows the new remainder;
 * - the refund button shows every digit of the claimable credit;
 * - the drawn card holds the whole wish (scrolls inside the square, focusable).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { abi, CHANGEME, deferred, IMD, ME, OTHER, P, snapshot, standIn, wish } from "./stand-in";

const h = vi.hoisted(() => ({ s: null as any, snap: null as any, fail: false, account: { address: undefined as string | undefined, isConnected: false, chainId: 1, connector: null } }));
vi.mock("wagmi", () => ({
  useAccount: () => h.account, useConfig: () => ({}), useDisconnect: () => ({ disconnect: () => {} }), usePublicClient: () => h.s.client,
  useConnect: () => ({ connectors: [], connect: () => {}, isPending: false, error: null, variables: undefined, reset: () => {} }),
}));
vi.mock("wagmi/actions", () => ({ getWalletClient: async () => h.s.wallet }));
vi.mock("../src/chain", () => ({
  readSnapshot: async () => { if (h.fail) throw new Error("rpc down"); return h.snap; }, readEnsCid: async () => null, readMintTxs: async () => ({ txs: {}, next: 0n }),
  readNames: async (_c: unknown, a: string[]) => Object.fromEntries(a.map((x) => [x.toLowerCase(), null])), jobCid: async () => null,
}));
import { App } from "../src/App";

const d: any = { chain: { id: 1 }, changeme: { address: CHANGEME, abi, abiHash: "" }, imd: { address: IMD }, network: { name: "Ethereum", explorer: "https://etherscan.io" }, walletAddChain: { chainId: "0x1" } };
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const box = () => screen.getByLabelText("your wish") as HTMLTextAreaElement;
const amountBox = () => document.querySelector(".amount") as HTMLInputElement;
const signs = () => h.s.calls.filter((c: any) => c.kind === "sign");

beforeEach(() => {
  (window as any).matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollTo = () => {};
  h.s = standIn({ allowance: 0n });
  h.fail = false;
  h.account = { address: ME, isConnected: true, chainId: 1, connector: null };
});
afterEach(cleanup);

/** Start a wish and hold the approve prompt open; returns the function that lets the wallet answer. */
async function holdApproval(label: string, amount?: string) {
  const gate = deferred<void>();
  let n = 0;
  h.s.answer(async (req: any) => { if (req.functionName === "approve") await gate.promise; return `0x${(++n).toString(16).padStart(64, "0")}`; });
  render(<App d={d} />);
  await screen.findByText("first");
  fireEvent.change(box(), { target: { value: "make it blue" } });
  if (amount) fireEvent.change(amountBox(), { target: { value: amount } });
  fireEvent.click(screen.getByRole("button", { name: label }));
  await flush(); await flush();
  expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", amount ? BigInt(Number(amount) * 10) * P : 4n * P]]);
  return async () => { gate.resolve(); await flush(); await flush(); await flush(); };
}

describe("the batch is read again after the approval, before the second prompt", () => {
  it("send now: the price drops from 0.5 to 0.3 while approving 0.4 → only approve is requested, the button shows 0.2", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    const release = await holdApproval("send now · 0.4 imd");
    h.snap = snapshot([wish(1n, "first", OTHER)], { price: 3n * P }); // same round, wish count and credit; only the quote moved
    await release();
    expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 4n * P]]);
    expect(h.s.calls.some((c: any) => c.fn === "contributeTo")).toBe(false);
    expect(screen.getByText(/the batch changed: it now needs 0\.2 imd/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "send now · 0.2 imd" })).toBeTruthy();
    expect(box().value).toBe("make it blue");
  });

  it("join: a typed 0.3 that is above the new remainder of 0.2 is not sent", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    const release = await holdApproval("join · 0.3 imd", "0.3");
    h.snap = snapshot([wish(1n, "first", OTHER)], { price: 3n * P });
    await release();
    expect(signs().map((c: any) => c.fn)).toEqual(["approve"]);
    expect(box().value).toBe("make it blue");
  });

  it("if the batch cannot be read after the approval, nothing else is sent and the draft stays", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    const release = await holdApproval("send now · 0.4 imd");
    h.fail = true;
    await release();
    expect(signs().map((c: any) => c.fn)).toEqual(["approve"]);
    expect(screen.getByText(/could not read the batch again after the approval/)).toBeTruthy();
    expect(box().value).toBe("make it blue");
  });

  it("unchanged batch: the call goes on with exactly the approved amount", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    const release = await holdApproval("send now · 0.4 imd");
    await release();
    expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 4n * P], ["contributeTo", 4n * P]]);
    expect(signs()[1].args).toEqual(["make it blue", 4n * P, 5n * P, 1n, 1n, []]);
  });
});

describe("wallet view", () => {
  it("the refund label carries every digit of the claimable credit", async () => {
    h.snap = snapshot([wish(1n, "mine", ME, { paid: 100045670000000000n, remaining: 100045670000000000n, refundableAt: 10n })]);
    render(<App d={d} />);
    await screen.findByText("mine");
    fireEvent.click(screen.getByRole("button", { name: "0x0000…00a1" }));
    expect(document.querySelector(".mine-row button")!.textContent).toBe("refund 0.10004567 imd");
  });

  it("the card holds the whole wish in a focusable scroll area, no clamp", async () => {
    const text = "fill in the blank with one word. leave room for the next person.";
    h.snap = snapshot([wish(1n, text, ME)]);
    render(<App d={d} />);
    await screen.findByText(text);
    fireEvent.click(screen.getByRole("button", { name: "0x0000…00a1" }));
    const w = document.querySelector(".nft .nft-wish") as HTMLElement;
    expect(w.textContent).toBe(text);
    expect(w.tabIndex).toBe(0);
    expect(w.getAttribute("aria-hidden")).toBeNull();
  });
});

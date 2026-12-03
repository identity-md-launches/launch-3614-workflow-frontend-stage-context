/**
 * "send now" costs what the open batch still needs, checked on the local stand-in (no network, nothing sent):
 * a batch holding 0.1 shows "send now · 0.4 imd" and approves exactly 0.4; an empty batch shows 0.5;
 * the join amount stops at the remainder, and a join of exactly the remainder is the same call as send now.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { abi, CHANGEME, IMD, ME, OTHER, P, snapshot, standIn, wish } from "./stand-in";

const h = vi.hoisted(() => ({ s: null as any, snap: null as any, phone: false, account: { address: undefined as string | undefined, isConnected: false, chainId: 1, connector: null } }));
vi.mock("wagmi", () => ({
  useAccount: () => h.account, useConfig: () => ({}), useDisconnect: () => ({ disconnect: () => {} }), usePublicClient: () => h.s.client,
  useConnect: () => ({ connectors: [], connect: () => {}, isPending: false, error: null, variables: undefined, reset: () => {} }),
}));
vi.mock("wagmi/actions", () => ({ getWalletClient: async () => h.s.wallet }));
vi.mock("../src/chain", () => ({
  readSnapshot: async () => h.snap, readEnsCid: async () => null, readMintTxs: async () => ({ txs: {}, next: 0n }),
  readNames: async (_c: unknown, a: string[]) => Object.fromEntries(a.map((x) => [x.toLowerCase(), null])), jobCid: async () => null,
}));
import { App } from "../src/App";

const d: any = { chain: { id: 1 }, changeme: { address: CHANGEME, abi, abiHash: "" }, imd: { address: IMD }, network: { name: "Ethereum", explorer: "https://etherscan.io" }, walletAddChain: { chainId: "0x1" } };
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const box = () => screen.getByLabelText("your wish") as HTMLTextAreaElement;
const amountBox = () => document.querySelector(".amount") as HTMLInputElement;
const signs = () => h.s.calls.filter((c: any) => c.kind === "sign");

beforeEach(() => {
  (window as any).matchMedia = (q: string) => ({ matches: h.phone, media: q, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollTo = () => {};
  h.s = standIn({ allowance: 0n });
  h.phone = false;
  h.account = { address: ME, isConnected: true, chainId: 1, connector: null };
});
afterEach(cleanup);

describe("send now pays the remainder", () => {
  it("a batch holding 0.1: the button says send now · 0.4 imd, approves exactly 0.4 and sends contributeTo with 0.4", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await screen.findByText("first");
    expect(screen.getByRole("button", { name: "send now · 0.4 imd" }).textContent).toBe("send now · 0.4 imd");
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush(); await flush();
    expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 4n * P], ["contributeTo", 4n * P]]);
    expect(signs()[0].args).toEqual([CHANGEME, 4n * P]); // approve(spender = the contract, exactly 0.4)
    expect(signs()[1].args).toEqual(["make it blue", 4n * P, 5n * P, 1n, 1n, []]);
  });

  it("an empty batch: send now · 0.5 imd, approving exactly 0.5", async () => {
    h.snap = snapshot([]);
    render(<App d={d} />);
    await flush(); await flush();
    expect(screen.getByRole("button", { name: "send now · 0.5 imd" })).toBeTruthy();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.5 imd" }));
    await flush(); await flush();
    expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 5n * P], ["contributeTo", 5n * P]]);
  });

  it("phone label: send · 0.4 imd", async () => {
    h.phone = true;
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await flush();
    fireEvent.click(document.querySelector(".minibar .btn")!);
    await screen.findByText("first");
    expect(screen.getByText("send · 0.4 imd")).toBeTruthy();
  });

  it("a quote with more than 4 decimals: the label shows the exact amount that is approved", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)], { price: 512345670000000000n });
    render(<App d={d} />);
    await screen.findByText("first");
    const btn = screen.getByRole("button", { name: "send now · 0.41234567 imd" });
    expect(btn.textContent).toBe("send now · 0.41234567 imd");
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.change(amountBox(), { target: { value: "9" } });
    expect(screen.getByRole("status").textContent).toBe("0.41234567 imd is all this batch still needs.");
    fireEvent.click(btn);
    await flush(); await flush();
    expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 412345670000000000n], ["contributeTo", 412345670000000000n]]);
  });

  it("never under the 0.1 minimum: with 0.45 of 0.5 in, it says 0.1", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    h.snap.rounds[0].available = 45n * P / 10n;
    render(<App d={d} />);
    await screen.findByText("first");
    expect(screen.getByRole("button", { name: "send now · 0.1 imd" })).toBeTruthy();
  });

  it("updates as wishes arrive and when the price changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      h.snap = snapshot([wish(1n, "first", OTHER)]);
      render(<App d={d} />);
      await screen.findByText("first");
      expect(screen.getByRole("button", { name: "send now · 0.4 imd" })).toBeTruthy();
      h.snap = snapshot([wish(1n, "first", OTHER), wish(2n, "second", OTHER)]);
      await act(async () => { vi.advanceTimersByTime(15000); });
      await flush();
      expect(screen.getByRole("button", { name: "send now · 0.3 imd" })).toBeTruthy();
      h.snap = snapshot([wish(1n, "first", OTHER), wish(2n, "second", OTHER)], { price: 8n * P });
      await act(async () => { vi.advanceTimersByTime(15000); });
      await flush();
      expect(screen.getByRole("button", { name: "send now · 0.6 imd" })).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  it("if the batch moved before signing, nothing is sent and the new amount shows", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await screen.findByText("first");
    fireEvent.change(box(), { target: { value: "make it blue" } });
    h.snap = snapshot([wish(1n, "first", OTHER), wish(2n, "second", OTHER)]); // read again just before sending
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush(); await flush();
    expect(signs()).toHaveLength(0);
    expect(screen.getByText(/the batch changed: it now needs 0\.3 imd/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "send now · 0.3 imd" })).toBeTruthy();
    expect(box().value).toBe("make it blue");
  });
});

describe("join amount", () => {
  it("starts at 0.1 and cannot go above the remainder", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await screen.findByText("first");
    expect(amountBox().value).toBe("0.1");
    fireEvent.change(amountBox(), { target: { value: "2" } });
    expect(amountBox().value).toBe("0.4");
    expect(screen.getByRole("status").textContent).toBe("0.4 imd is all this batch still needs.");
    fireEvent.change(amountBox(), { target: { value: "0.25" } });
    expect(screen.getByRole("status").textContent).toBe("");
    expect(amountBox().value).toBe("0.25");
    expect(screen.getByLabelText("amount to join with, in imd, from 0.1 to 0.4")).toBe(amountBox());
  });

  it("a join below the remainder sends that amount; it never seals the batch", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await screen.findByText("first");
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.change(amountBox(), { target: { value: "0.2" } });
    fireEvent.click(screen.getByRole("button", { name: "join · 0.2 imd" }));
    await flush(); await flush();
    expect(signs().map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 2n * P], ["contributeTo", 2n * P]]);
  });

  it("a join of exactly the remainder does the same as send now", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await screen.findByText("first");
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.change(amountBox(), { target: { value: "0.4" } });
    fireEvent.click(screen.getByRole("button", { name: "join · 0.4 imd" }));
    await flush(); await flush();
    expect(signs().map((c: any) => [c.fn, c.args])).toEqual([["approve", [CHANGEME, 4n * P]], ["contributeTo", ["make it blue", 4n * P, 5n * P, 1n, 1n, []]]]);
  });

  it("when a wish arrives, a typed amount above the new remainder comes down to it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      h.snap = snapshot([wish(1n, "first", OTHER)]);
      render(<App d={d} />);
      await screen.findByText("first");
      fireEvent.change(amountBox(), { target: { value: "0.4" } });
      h.snap = snapshot([wish(1n, "first", OTHER), wish(2n, "second", OTHER), wish(3n, "third", OTHER)]);
      await act(async () => { vi.advanceTimersByTime(15000); });
      await flush();
      expect(amountBox().value).toBe("0.2");
    } finally { vi.useRealTimers(); }
  });
});

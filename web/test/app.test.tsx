import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { abi, CHANGEME, IMD, ME, OTHER, P, mintLog, snapshot, standIn, wish } from "./stand-in";

const h = vi.hoisted(() => ({ s: null as any, snap: null as any, account: { address: undefined as string | undefined, isConnected: false, chainId: 1, connector: null } }));
vi.mock("wagmi", () => ({
  useAccount: () => h.account,
  useConfig: () => ({}),
  useDisconnect: () => ({ disconnect: () => { h.account = { ...h.account, address: undefined, isConnected: false }; } }),
  usePublicClient: () => h.s.client,
  useConnect: () => ({ connectors: [], connect: () => {}, isPending: false, error: null, variables: undefined, reset: () => {} }),
}));
vi.mock("wagmi/actions", () => ({ getWalletClient: async () => h.s.wallet }));
vi.mock("../src/chain", () => ({
  readSnapshot: async () => h.snap,
  readEnsCid: async () => null,
  readMintTxs: async () => ({ txs: { "1": "0x" + "11".repeat(32) }, next: 0n }),
  readNames: async (_c: unknown, a: string[]) => Object.fromEntries(a.map((x) => [x.toLowerCase(), x.toLowerCase() === OTHER.toLowerCase() ? "alice.eth" : null])),
  jobCid: async () => null, projectHead: async () => null, readResultUri: async () => null, fetchResultDocument: async () => null,
}));
import { App } from "../src/App";

const d: any = {
  chain: { id: 1 }, changeme: { address: CHANGEME, abi, abiHash: "" }, imd: { address: IMD },
  network: { name: "Ethereum", explorer: "https://etherscan.io" }, walletAddChain: { chainId: "0x1" },
};
const connect = () => { h.account = { address: ME, isConnected: true, chainId: 1, connector: null }; };
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const box = () => screen.getByLabelText("your wish") as HTMLTextAreaElement;

beforeEach(() => {
  (window as any).matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollTo = () => {};
  h.s = standIn({ allowance: 0n });
  h.snap = snapshot();
  h.account = { address: undefined, isConnected: false, chainId: 1, connector: null };
});
afterEach(cleanup);

describe("the chat panel", () => {
  it("opens on the chat with the three changeme bubbles, the live wish as plain text, and one progress line", async () => {
    h.snap = snapshot([wish(1n, "<img src=x onerror=alert(1)>", OTHER)]);
    const { container } = render(<App d={d} />);
    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(container.querySelector("img[src=x]")).toBeNull();
    expect(screen.getByText("this site is owned by a contract, not a person.")).toBeTruthy();
    expect(screen.getByText("anyone can change it with a wish. from 0.1 imd you join a batch. it goes out when it reaches the price of one build (0.5 imd today). pay what is still missing and it goes out now. every wish mints a change nft.")).toBeTruthy();
    expect(screen.getByText("batch 1 · 0.1 of 0.5 imd · 4 wishes to go")).toBeTruthy();
    expect(screen.getByText("batch 1 · waiting")).toBeTruthy();
    expect(await screen.findByText("alice.eth")).toBeTruthy();
    expect(screen.getByText("change #1 · 0.1 imd").closest("a")?.getAttribute("href")).toBe("https://etherscan.io/tx/0x" + "11".repeat(32));
    expect(screen.getByText("no version yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "wishes" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "join · 0.1 imd" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "send now · 0.4 imd" })).toBeTruthy();
  });

  it("sending: approve exactly, bubble dashed with sending… once signed, solid with change #N when mined", async () => {
    connect();
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush(); await flush();
    expect(box().value).toBe("");
    const bubble = screen.getByText("make it blue").closest(".msg")!;
    expect(bubble.className).toContain("sending");
    expect(bubble.textContent).toContain("sending…");
    expect(bubble.className).toContain("mine");
    const signs = h.s.calls.filter((c: any) => c.kind === "sign");
    expect(signs.map((c: any) => [c.fn, c.args[1]])).toEqual([["approve", 4n * P], ["contributeTo", 4n * P]]);
    expect(signs[1].args).toEqual(["make it blue", 4n * P, 5n * P, 1n, 1n, []]);
    const hash = "0x" + (2).toString(16).padStart(64, "0");
    await act(async () => { h.s.land(hash, [mintLog(2n, ME, 1n, 4n * P, "make it blue")]); });
    await flush();
    const done = screen.getByText("make it blue").closest(".msg")!;
    expect(done.className).not.toContain("sending");
    expect(done.textContent).toContain("change #2 · 0.4 imd");
  });

  it("a rejected prompt removes nothing, puts the text back and says why in one line", async () => {
    connect();
    h.s = standIn({ allowance: 5n * P });
    h.s.answer(async () => { throw Object.assign(new Error("User rejected the request."), { code: 4001 }); });
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "join · 0.1 imd" }));
    await flush(); await flush();
    expect(box().value).toBe("make it blue");
    expect(screen.queryByText("sending…")).toBeNull();
    expect(screen.getByText("you declined in your wallet. nothing was sent.")).toBeTruthy();
  });

  it("a wish that fails on chain after signing: the bubble is removed and the text returns", async () => {
    connect();
    h.s = standIn({ allowance: P });
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.change(box(), { target: { value: "make it red" } });
    fireEvent.click(screen.getByRole("button", { name: "join · 0.1 imd" }));
    await flush(); await flush();
    expect(screen.getByText("make it red").closest(".msg")!.className).toContain("sending");
    await act(async () => { h.s.land("0x" + (1).toString(16).padStart(64, "0"), [], "reverted"); });
    await flush();
    expect(screen.queryByText("make it red", { selector: ".bubble" })).toBeNull();
    expect(box().value).toBe("make it red");
    expect(screen.getByText("the transaction reverted on chain; nothing changed.")).toBeTruthy();
  });

  it("the join amount can be raised and never goes below 0.1", async () => {
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.change(screen.getByLabelText(/join with/), { target: { value: "0.25" } });
    expect(screen.getByRole("button", { name: "join · 0.25 imd" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/join with/), { target: { value: "0.05" } });
    expect(screen.getByText("join with at least 0.1 imd.")).toBeTruthy();
  });
});

describe("bar, views and wallet", () => {
  it("? shows the brief's text with the live price, and the sound switch survives storage being unavailable", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("denied"); });
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.click(screen.getByRole("button", { name: "what is this" }));
    expect(screen.getByText("what is this")).toBeTruthy();
    const how = screen.getByText(/from 0\.1 imd you join a batch\./);
    expect(how.innerHTML.split("<br>").slice(0, 2)).toEqual(["from 0.1 imd you join a batch.", "it goes out when it reaches the price of one build. pay what is still missing and it goes out now."]);
    expect(how.textContent).not.toContain("sends your wish now");
    expect(screen.getByRole("link", { name: "how this was built" }).getAttribute("href")).toBe("https://explorer.imd.fun/jobs/04b0df4c-a8da-430a-94d0-8fdc0d8f9bcd");
    expect(screen.getByRole("link", { name: "contract" }).getAttribute("target")).toBe("_blank");
    const sw = screen.getByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sw);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    spy.mockRestore();
  });

  it("× closes the panel and any bar button opens it again", async () => {
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.click(screen.getByRole("button", { name: "close the panel" }));
    expect(document.getElementById("panel")!.hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "wishes" }));
    expect(document.getElementById("panel")!.hidden).toBe(false);
  });

  it("wallet view: your wishes newest first, a drawn card, the transaction link and no opensea link, refund only when allowed", async () => {
    connect();
    h.snap = snapshot([wish(1n, "first", OTHER), wish(2n, "mine waiting", ME, { refundableAt: 5000n }), wish(3n, "mine refundable", ME, { refundableAt: 10n })]);
    render(<App d={d} />);
    await screen.findByText("first");
    fireEvent.click(screen.getByRole("button", { name: "0x0000…00a1" }));
    expect(screen.getByText("your wishes")).toBeTruthy();
    const rows = [...document.querySelectorAll(".mine-row")];
    expect(rows.map((r) => r.querySelector("strong")!.textContent)).toEqual(["change #3", "change #2"]);
    expect(rows[1].textContent).toContain("waiting in batch 1");
    expect(document.querySelector(".wallet a[href*='opensea']")).toBeNull();
    expect(document.querySelector(".wallet img")).toBeNull();
    const card = rows[0].querySelector(".nft")!;
    expect([...card.children].map((c) => c.textContent)).toEqual(["changeme", "change #3", "mine refundable", "batch 1"]);
    expect(card.getAttribute("aria-label")).toBe("change #3 (batch 1)");
    expect(card.querySelector(".nft-wish")!.getAttribute("tabindex")).toBe("0");
    expect(rows[0].querySelector("button")!.textContent).toBe("refund 0.1 imd");
    expect(rows[1].querySelector("button")).toBeNull();
    fireEvent.click(rows[0].querySelector("button")!);
    await flush(); await flush();
    expect(h.s.calls.filter((c: any) => c.kind === "sign").map((c: any) => [c.fn, c.args])).toEqual([["refund", [3n]]]);
    fireEvent.click(screen.getByRole("button", { name: "disconnect" }));
  });

  it("with no wishes the wallet view says so", async () => {
    connect();
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.click(screen.getByRole("button", { name: "0x0000…00a1" }));
    expect(screen.getByText("you have not made a wish yet.")).toBeTruthy();
  });
});

describe("keyboard", () => {
  it("escape closes the panel", async () => {
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.getElementById("panel")!.hidden).toBe(true);
  });
});

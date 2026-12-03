import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CHANGEME, IMD, OTHER, P, abi, snapshot, standIn, wish } from "./stand-in";
import { RoundState } from "../src/logic";

const h = vi.hoisted(() => ({ s: null as any, snap: null as any, phone: false }));
vi.mock("wagmi", () => ({
  useAccount: () => ({ address: undefined, isConnected: false, chainId: 1, connector: null }),
  useConfig: () => ({}),
  useDisconnect: () => ({ disconnect: () => {} }),
  usePublicClient: () => h.s.client,
  useConnect: () => ({ connectors: [], connect: () => {}, isPending: false, error: null, variables: undefined, reset: () => {} }),
}));
vi.mock("wagmi/actions", () => ({ getWalletClient: async () => h.s.wallet }));
vi.mock("../src/chain", () => ({
  readSnapshot: async () => h.snap,
  readEnsCid: async () => null,
  readMintTxs: async () => ({ txs: {}, next: 0n }),
  readNames: async (_c: unknown, a: string[]) => Object.fromEntries(a.map((x) => [x.toLowerCase(), null])),
  readTokenUri: async () => null,
  jobCid: async () => null, projectHead: async () => null, readResultUri: async () => null, fetchResultDocument: async () => null,
}));
import { App } from "../src/App";

const d: any = {
  chain: { id: 1 }, changeme: { address: CHANGEME, abi, abiHash: "" }, imd: { address: IMD },
  network: { name: "Ethereum", explorer: "https://etherscan.io" }, walletAddChain: { chainId: "0x1" },
};
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

/** Two built versions (batches 1 and 2) and the open batch 3. */
const history = () => {
  const s = snapshot([wish(5n, "open wish", OTHER, { roundId: 3n })]);
  const built = (id: bigint, v: bigint, text: string, tokenId: bigint) => ({ ...s.rounds[0], id, state: RoundState.Built, version: v, wishes: [wish(tokenId, text, OTHER, { roundId: id })] });
  return { ...s, openRound: 3n, nextRound: 3n, versionCount: 2n,
    rounds: [{ ...s.rounds[0], id: 3n }, built(2n, 2n, "second wish", 2n), built(1n, 1n, "first wish", 1n)],
    versions: [{ v: 1n, roundId: 1n, attemptId: 1n, resultHash: "0x", jobId: "" }, { v: 2n, roundId: 2n, attemptId: 2n, resultHash: "0x", jobId: "" }] };
};

beforeEach(() => {
  (window as any).matchMedia = (q: string) => ({ matches: h.phone, media: q, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollTo = () => {};
  h.s = standIn();
  h.snap = snapshot();
  h.phone = false;
});
afterEach(cleanup);

describe("before version 1", () => {
  it("desktop: no arrows, grey 'no version yet', never 0/0; the canvas invites a wish", async () => {
    render(<App d={d} />);
    await screen.findByText(/fill in the blank/);
    expect(screen.queryByRole("button", { name: "older version" })).toBeNull();
    expect(screen.queryByRole("button", { name: "newer version" })).toBeNull();
    expect(screen.getByText("no version yet").className).toContain("vlabel");
    expect(document.body.textContent).not.toContain("0/0");
    expect(document.querySelector(".canvas p")!.textContent).toBe("nobody has changed it yet. anyone can: add a wish.");
    expect(screen.getByText("anyone can change this site. add your wish below.")).toBeTruthy();
    expect(screen.getByLabelText("your wish").getAttribute("placeholder")).toBe("your wish for this site, e.g. make the background a sunset");
    // no visible "join with … imd" line; only the amount box's screen-reader label says it
    expect(screen.queryAllByText(/join with/).filter((e) => !e.classList.contains("sr-only"))).toHaveLength(0);
    expect(screen.getByText("0/140").closest(".wishbox")).toBeTruthy();
    expect(screen.getByText("join")).toBeTruthy();
  });

  it("phone: nothing where the version would be; the bottom button says add a wish; the sheet uses the short labels", async () => {
    h.phone = true;
    render(<App d={d} />);
    await flush();
    expect(screen.queryByText("no version yet")).toBeNull();
    expect(document.querySelector(".versions")).toBeNull();
    expect(document.body.textContent).not.toContain("0/0");
    expect(screen.getByText("batch 1 · 0.1 / 0.5 imd · 4 to go")).toBeTruthy();
    fireEvent.click(document.querySelector(".minibar .btn")!);
    await screen.findByText(/fill in the blank/);
    expect(screen.getByText("send · 0.5 imd")).toBeTruthy();
    expect((screen.getByLabelText("your wish") as HTMLTextAreaElement).rows).toBe(1);
    expect(screen.getByText("exact approval. a batch fails if one wish is refused.")).toBeTruthy();
  });
});

describe("one continuous history", () => {
  it("orders batches oldest first with the open batch last; arrows step versions; a version line picks the version", async () => {
    h.snap = history();
    render(<App d={d} />);
    await screen.findByText("open wish");
    const texts = [...document.querySelectorAll(".log > li")].map((li) => li.textContent ?? "");
    const at = (t: string) => texts.findIndex((x) => x.includes(t));
    expect(at("first wish")).toBeLessThan(at("version 1 built"));
    expect(at("version 1 built")).toBeLessThan(at("second wish"));
    expect(at("version 2 built")).toBeLessThan(at("batch 3 · waiting"));
    expect(at("batch 3 · waiting")).toBeLessThan(at("open wish"));
    expect(screen.getByText("version 2 of 2")).toBeTruthy();
    expect(document.querySelector('[data-version="2"]')!.className).toContain("sel");
    fireEvent.click(screen.getByRole("button", { name: "older version" }));
    expect(screen.getByText("version 1 of 2")).toBeTruthy();
    expect(document.querySelector('[data-version="1"]')!.className).toContain("sel");
    fireEvent.click(screen.getByRole("button", { name: "version 2 built" }));
    expect(screen.getByText("version 2 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "version 1 built" }));
    expect(screen.getByText("version 1 of 2")).toBeTruthy();
    // "wishes" returns to the open batch and the latest version
    fireEvent.click(screen.getByRole("button", { name: "wishes" }));
    expect(screen.getByText("version 2 of 2")).toBeTruthy();
    expect(document.getElementById("panel")!.hidden).toBe(false);
  });
});

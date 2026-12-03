import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Panel, type PanelProps } from "../src/Panel";
import { HeadMode, RoundState, type Snapshot } from "../src/logic";
afterEach(cleanup);

const snap = (): Snapshot => ({
  now: 1000n, openRound: 1n, nextRound: 1n, versionCount: 0n, activeAttempt: 0n, recoveringRound: 0n, newestCandidate: 0n, headAttempt: 0n,
  head: { mode: HeadMode.Open, parentJobId: "" }, prices: { open: 5n * 10n ** 17n, cont: 5n * 10n ** 17n }, price: 5n * 10n ** 17n,
  rounds: [{ id: 1n, state: RoundState.Open, wishCount: 2, attemptCount: 0, lastAttempt: 0n, version: 0n, contributed: 2n * 10n ** 17n, available: 10n ** 17n,
    wishes: [
      { tokenId: 1n, wish: "<img src=x onerror=alert(1)>", cancelled: false, remaining: 10n ** 17n, refundableAt: 0n, contributor: "0x1" },
      { tokenId: 2n, wish: "make it pink", cancelled: true, remaining: 0n, refundableAt: 0n, contributor: "0x1" },
    ] }],
  versions: [], attempts: {},
});
const props = (over: Partial<PanelProps> = {}): PanelProps => ({
  snap: snap(), loadError: null, nav: { title: "live site", canPrev: false, canNext: false, onPrev: vi.fn(), onNext: vi.fn(), round: null },
  wallet: "ready", chainName: "Ethereum", balance: 10n ** 18n, busy: false, status: null, offers: [],
  onContribute: vi.fn(), onOffer: vi.fn(), onConnect: vi.fn(), ...over,
});
const type = (v: string) => fireEvent.change(screen.getByLabelText("your wish"), { target: { value: v } });

describe("panel", () => {
  it("shows live batch progress and what the next rebuild needs", () => {
    render(<Panel {...props()} />);
    expect(screen.getByText(/0.1 \/ 0.5 imd in batch 1 · 1 wish/)).toBeTruthy();
    expect(screen.getByText(/0.4 imd to go: 4 more wishes/)).toBeTruthy();
  });
  it("renders wishes as text, labels cancelled ones", () => {
    const { container } = render(<Panel {...props()} />);
    expect(container.querySelector("img[src=x]")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(screen.getByText("cancelled")).toBeTruthy();
    expect(screen.getByText("#2")).toBeTruthy();
  });
  it("counts characters live and explains a refused character", () => {
    render(<Panel {...props()} />);
    type("hello World");
    expect(screen.getByText("11/140")).toBeTruthy();
    expect(screen.getByText("use lowercase letters")).toBeTruthy();
    expect((screen.getByRole("button", { name: /send now/ }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("send now pays the full live price; join pays the typed amount", () => {
    const p = props();
    render(<Panel {...p} />);
    type("make it rain");
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.5 imd" }));
    expect(p.onContribute).toHaveBeenLastCalledWith("make it rain", 5n * 10n ** 17n);
    fireEvent.change(screen.getByLabelText(/amount to join with/), { target: { value: "0.25" } });
    fireEvent.click(screen.getByRole("button", { name: "join the batch" }));
    expect(p.onContribute).toHaveBeenLastCalledWith("make it rain", 25n * 10n ** 16n);
    fireEvent.change(screen.getByLabelText(/amount to join with/), { target: { value: "0.05" } });
    expect((screen.getByRole("button", { name: "join the batch" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("asks a disconnected visitor to connect instead of sending", () => {
    const p = props({ wallet: "disconnected" });
    render(<Panel {...p} />);
    type("make it rain");
    fireEvent.click(screen.getByRole("button", { name: /send now/ }));
    expect(p.onConnect).toHaveBeenCalled();
    expect(p.onContribute).not.toHaveBeenCalled();
  });
  it("keeps sending disabled on the wrong chain or without a price", () => {
    render(<Panel {...props({ wallet: "wrong-chain" })} />);
    type("make it rain");
    expect((screen.getByRole("button", { name: /send now/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/switch your wallet to ethereum/)).toBeTruthy();
    cleanup();
    const s = snap(); s.price = null;
    render(<Panel {...props({ snap: s })} />);
    type("make it rain");
    expect((screen.getByRole("button", { name: /send now/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/wishes are paused/)).toBeTruthy();
  });
  it("offers secondary calls with their explanation and reports receipt outcomes", () => {
    const p = props({ offers: [{ kind: "refund", tokenId: 1n, amount: 10n ** 17n }], status: { kind: "ok", lines: ["change #3 minted for your wish."], links: [{ href: "https://etherscan.io/nft/x/3", text: "see change #3" }] } });
    render(<Panel {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "refund 0.1 imd" }));
    expect(p.onOffer).toHaveBeenCalledWith({ kind: "refund", tokenId: 1n, amount: 10n ** 17n });
    expect(screen.getByRole("link", { name: "see change #3" })).toBeTruthy();
  });
});

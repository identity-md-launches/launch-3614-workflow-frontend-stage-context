/**
 * The repair pass, on the local stand-in (no network, no keys, nothing is sent anywhere):
 * the IMD balance on Ethereum is checked before any approval, the token's own refusals are
 * translated, an existing approval is reused, and a build's proof is recorded from the stored
 * result document (test/fixtures/result-v1.json, the bytes the live contract's version 1 committed to).
 */
import docText from "./fixtures/result-v1.json?raw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { encodeErrorResult, keccak256, toHex } from "viem";
import { abi, CHANGEME, IMD, ME, OTHER, P, deferred, snapshot, standIn, wish } from "./stand-in";
import { sendCall } from "../src/send";
import { explain } from "../src/receipts";
import { imdErrorAbi } from "../src/imd";
import { gatewayUrl, headProof, proofDocument } from "../src/proof";
import { AttemptStatus, HeadMode, RoundState, type Snapshot } from "../src/logic";

const DOC = new TextEncoder().encode(docText); // ASCII, no trailing newline: the exact committed bytes
const DOC_HEX = toHex(DOC);
const RESULT_HASH = keccak256(DOC_HEX);
const URI = "ipfs://bafybeihtdusevxb5ushppfzlnhaowfn75j64les6xuamgnnxz4kclzi6iy/result.json";
const SETTLED = 1_000_000n;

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
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const box = () => screen.getByLabelText("your wish") as HTMLTextAreaElement;
const signs = () => h.s.calls.filter((c: any) => c.kind === "sign");
const status = () => document.querySelector(".status-line")!;

/** Version 1 built by attempt 1 and not proven; batch 2 open with 0.1 in it. `now` decides needs (within the day) or late. */
function needsProof(now = SETTLED + 3600n, mode = HeadMode.NeedsProof): Snapshot {
  const base = snapshot([wish(2n, "second", OTHER, { roundId: 2n })]);
  return {
    ...base, now, openRound: 2n, nextRound: 2n, versionCount: 1n, headAttempt: 1n, head: { mode, parentJobId: "" },
    rounds: [
      { id: 1n, state: RoundState.Built, wishCount: 1, attemptCount: 1, lastAttempt: 1n, version: 1n, contributed: 5n * P, available: 0n, wishes: [wish(1n, "first", OTHER)] },
      { ...base.rounds[0], id: 2n },
    ],
    versions: [{ v: 1n, roundId: 1n, attemptId: 1n, resultHash: RESULT_HASH, jobId: "" }],
    attempts: { "1": { id: 1n, round: 1n, status: AttemptStatus.Succeeded, sentAt: SETTLED - 600n, settledAt: SETTLED, resultHash: RESULT_HASH, jobId: "", parentJobId: "" } },
  };
}

/** The settlement event lives in the block mined at SETTLED; blocks are 12s apart. */
function chainReads(client: any, uri = URI) {
  const TOP = 5000n, TOP_TS = SETTLED + 12n * 300n;
  client.getBlock = async (a?: { blockNumber?: bigint }) => {
    const n = a?.blockNumber ?? TOP;
    return { number: n, timestamp: TOP_TS - (TOP - n) * 12n };
  };
  client.getLogs = async (a: any) => {
    h.s.calls.push({ kind: "logs", args: [a.fromBlock, a.toBlock, a.args] });
    return a.fromBlock === TOP - 300n && a.args.attemptId === 1n ? [{ args: { uri, uriLength: BigInt(uri.length) } }] : [];
  };
}

beforeEach(() => {
  (window as any).matchMedia = (q: string) => ({ matches: h.phone, media: q, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollTo = () => {};
  h.s = standIn({ allowance: 0n });
  h.phone = false;
  h.account = { address: ME, isConnected: true, chainId: 1, connector: null };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    h.s.calls.push({ kind: "fetch", args: [url] });
    return new Response(DOC, { status: 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const target = { imd: IMD, changeme: { address: CHANGEME, abi } } as const;

describe("the balance comes first", () => {
  it("sendCall with 0 imd stops before the approval: no simulate, no prompt", async () => {
    const s = standIn({ balance: 0n });
    const e = await sendCall(s.client, s.wallet, target, ME, { functionName: "contributeTo", args: ["x", 4n * P, 5n * P, 1n, 1n, []], approve: 4n * P }).catch((x) => x);
    expect(s.calls.map((c) => c.fn)).toEqual(["balanceOf"]);
    expect(explain(e)).toEqual({ text: "this wallet has 0 imd on ethereum. you need 0.4 imd.", link: { href: "https://imd.fun", text: "get imd" } });
  });

  it("the page: a wallet with 0 imd presses send now and is shown one line and get imd; nothing is approved or signed", async () => {
    h.s.setBalance(0n);
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await flush();
    expect(screen.getByText("your balance: 0 imd on ethereum")).toBeTruthy();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush();
    expect(status().textContent).toBe("this wallet has 0 imd on ethereum. you need 0.4 imd. get imd");
    expect(screen.getByRole("link", { name: "get imd" }).getAttribute("href")).toBe("https://imd.fun");
    expect(signs()).toEqual([]);
    expect(h.s.calls.some((c: any) => c.kind === "simulate")).toBe(false);
    expect(box().value).toBe("make it blue"); // the wish stays in the box
  });

  it("shows the real numbers: 0.25 held, 0.4 needed", async () => {
    h.s.setBalance(25n * P / 10n);
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    render(<App d={d} />);
    await flush();
    expect(screen.getByText("your balance: 0.25 imd on ethereum")).toBeTruthy();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush();
    expect(status().textContent).toContain("this wallet has 0.25 imd on ethereum. you need 0.4 imd.");
    expect(signs()).toEqual([]);
  });

  it("no balance line without a wallet", async () => {
    h.account = { address: undefined, isConnected: false, chainId: 1, connector: null };
    h.snap = snapshot();
    render(<App d={d} />);
    await flush();
    expect(document.querySelector(".balance")).toBeNull();
  });
});

describe("the token's own refusals, translated", () => {
  const reverted = (data: `0x${string}`) => ({ name: "ContractFunctionExecutionError", shortMessage: `The contract function "contributeTo" reverted with the following signature:\n${data.slice(0, 10)}`, cause: { name: "ContractFunctionRevertedError", raw: data, signature: data.slice(0, 10) } });
  it("insufficient balance becomes the balance line, with its numbers", () => {
    const data = encodeErrorResult({ abi: imdErrorAbi, errorName: "ERC20InsufficientBalance", args: [ME, 0n, 4n * P] });
    expect(explain(reverted(data))).toEqual({ text: "this wallet has 0 imd on ethereum. you need 0.4 imd.", link: { href: "https://imd.fun", text: "get imd" } });
  });
  it("insufficient allowance asks for the exact approval again", () => {
    const data = encodeErrorResult({ abi: imdErrorAbi, errorName: "ERC20InsufficientAllowance", args: [CHANGEME, 0n, 4n * P] });
    expect(explain(reverted(data)).text).toBe("the approval is missing. send again and approve the exact amount.");
  });
  it("a refusal the site cannot name keeps its raw code for details", () => {
    const e = explain(reverted("0xdeadbeef"));
    expect(e.text).toBe("the transaction was refused, nothing was sent.");
    expect(e.details).toBe("0xdeadbeef");
  });
  it("the page shows the raw code behind a details disclosure", async () => {
    h.snap = snapshot([wish(1n, "first", OTHER)]);
    h.s.answer(async () => { throw reverted("0x12345678"); });
    render(<App d={d} />);
    await flush();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush();
    expect(status().firstChild?.textContent).toBe("the transaction was refused, nothing was sent.");
    expect(status().querySelector("details summary")?.textContent).toBe("details");
    expect(status().querySelector("details code")?.textContent).toBe("0x12345678");
  });
});

describe("an existing approval is reused", () => {
  it("skips the approval and says so", async () => {
    const s = standIn({ allowance: 5n * P });
    const steps: string[] = [];
    let seen = "";
    s.answer(async () => { seen = steps[steps.length - 1]; return ("0x" + "1".repeat(64)) as any; });
    await sendCall(s.client, s.wallet, target, ME, { functionName: "contributeTo", args: ["x", 4n * P, 5n * P, 1n, 1n, []], approve: 4n * P }, { step: (t) => steps.push(t), signed: (hash) => s.land(hash, []) });
    expect(s.calls.filter((c) => c.kind === "sign").map((c) => c.fn)).toEqual(["contributeTo"]);
    expect(seen).toBe("already approved. confirm the wish in your wallet.");
  });
});

describe("recording a build's proof", () => {
  it("the stored document is the one the live contract committed to for version 1", () => {
    expect(RESULT_HASH).toBe("0xdcebfd05a7b706008b0895e748f13bf69ae04f9c1b56b28a39641145d7d6eba2");
  });
  it("headProof: needs within the day, late after it, nothing once proven", () => {
    expect(headProof(needsProof())).toMatchObject({ kind: "needs", v: 1n, attemptId: 1n, deadline: SETTLED + 86400n });
    expect(headProof(needsProof(SETTLED + 86400n, HeadMode.Unknown))).toMatchObject({ kind: "late", v: 1n });
    const proven = needsProof(); proven.attempts["1"].jobId = "8c9c2694-4fd5-467f-beb2-7698ca5100ef"; proven.head = { mode: HeadMode.Continue, parentJobId: proven.attempts["1"].jobId };
    expect(headProof(proven)).toBeNull();
  });
  it("the gateway address of an ipfs uri", () => {
    expect(gatewayUrl(URI)).toBe("https://imd-ipfs.xyz/ipfs/bafybeihtdusevxb5ushppfzlnhaowfn75j64les6xuamgnnxz4kclzi6iy/result.json");
    expect(gatewayUrl("javascript:alert(1)")).toBeNull();
  });
  it("proofDocument reads the settlement block only and returns the exact stored bytes", async () => {
    const s = standIn(); h.s = s; chainReads(s.client);
    const bytes = await proofDocument(s.client as any, CHANGEME, headProof(needsProof())!);
    expect(bytes).toBe(DOC_HEX);
    const logs = s.calls.filter((c) => c.kind === "logs");
    expect(logs).toHaveLength(1);
    expect(logs[0].args![0]).toBe(logs[0].args![1]); // one block, not a range
  });

  it("the page: one line at the top with the deadline; the button builds proveJob(1, exact bytes), checked first, gas only", async () => {
    chainReads(h.s.client);
    h.snap = needsProof();
    render(<App d={d} />);
    await flush();
    const notice = document.querySelector(".notice")!;
    expect(notice.querySelector("p")!.textContent).toBe("version 1 is built. record its proof so the next batch can go out (gas only).");
    expect(notice.querySelector("time")!.getAttribute("datetime")).toBe(new Date(Number(SETTLED + 86400n) * 1000).toISOString());
    fireEvent.click(screen.getByRole("button", { name: "record proof" }));
    await flush();
    const order = h.s.calls.filter((c: any) => c.kind !== "read" && c.kind !== "logs").map((c: any) => `${c.kind}:${c.fn ?? c.args[0]}`);
    expect(order).toEqual(["fetch:https://imd-ipfs.xyz/ipfs/bafybeihtdusevxb5ushppfzlnhaowfn75j64les6xuamgnnxz4kclzi6iy/result.json", "simulate:proveJob", "sign:proveJob"]);
    expect(signs()[0].args).toEqual([1n, DOC_HEX]);
    expect(h.s.calls.some((c: any) => c.fn === "approve")).toBe(false); // gas only: nothing approved
  });

  it("says plainly when the document does not match, and signs nothing", async () => {
    chainReads(h.s.client);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new TextEncoder().encode('{"jobId":"00000000-0000-0000-0000-000000000000"}'), { status: 200 })));
    h.snap = needsProof();
    render(<App d={d} />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "record proof" }));
    await flush();
    expect(status().textContent).toBe("the result document does not match the hash the contract was given, so nothing was sent.");
    expect(signs()).toEqual([]);
  });

  it("a wish that fills the batch: the proof first, then the wish (two confirmations after the approval)", async () => {
    chainReads(h.s.client);
    h.snap = needsProof();
    const s = h.s;
    let n = 0;
    const proofPrompt = deferred<void>();
    s.answer(async (req: any) => {
      const hash = `0x${(++n).toString(16).padStart(64, "0")}`;
      if (req.functionName === "proveJob") await proofPrompt.promise; // the wallet prompt stays open until the test answers it
      if (req.functionName !== "approve") setTimeout(() => s.land(hash, []), 0);
      return hash;
    });
    render(<App d={d} />);
    await flush();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush();
    expect(status().textContent).toBe("first record version 1's proof, then your wish goes out. confirm the proof in your wallet.");
    expect(signs().map((c: any) => c.fn)).toEqual(["proveJob"]);
    proofPrompt.resolve();
    await flush(); await flush();
    expect(signs().map((c: any) => c.fn)).toEqual(["proveJob", "approve", "contributeTo"]);
    expect(signs()[2].args).toEqual(["make it blue", 4n * P, 5n * P, 2n, 1n, []]);
  });

  it("declining the proof still sends the wish; the full batch waits for the proof", async () => {
    chainReads(h.s.client);
    h.snap = needsProof();
    const s = h.s;
    let n = 0;
    s.answer(async (req: any) => {
      if (req.functionName === "proveJob") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      const hash = `0x${(++n).toString(16).padStart(64, "0")}`;
      if (req.functionName === "contributeTo") setTimeout(() => s.land(hash, []), 0);
      return hash;
    });
    render(<App d={d} />);
    await flush();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: "send now · 0.4 imd" }));
    await flush(); await flush();
    expect(signs().map((c: any) => c.fn)).toEqual(["proveJob", "approve", "contributeTo"]);
    expect(status().textContent).toBe("your wish is in. the full batch waits for version 1's proof.");
  });

  it("a join that does not fill the batch never asks for the proof", async () => {
    chainReads(h.s.client);
    h.snap = needsProof();
    render(<App d={d} />);
    await flush();
    fireEvent.change(box(), { target: { value: "make it blue" } });
    fireEvent.click(screen.getByRole("button", { name: /^join/ }));
    await flush();
    expect(signs().map((c: any) => c.fn)).toEqual(["approve", "contributeTo"]);
  });

  it("past the day: one line that a manual retry is needed, a link to the contract, no button", async () => {
    h.snap = needsProof(SETTLED + 90000n, HeadMode.Unknown);
    render(<App d={d} />);
    await flush();
    const notice = document.querySelector(".notice")!;
    expect(notice.textContent).toBe("version 1's proof was not recorded in time. the next build needs a manual retry. see the contract");
    expect(notice.querySelector("a")!.getAttribute("href")).toBe(`https://etherscan.io/address/${CHANGEME}`);
    expect(notice.querySelector("button")).toBeNull();
  });

  it("once proven: no notice, and version 1 built gains see the job", async () => {
    const s = needsProof(); const job = "8c9c2694-4fd5-467f-beb2-7698ca5100ef";
    s.attempts["1"].jobId = job; s.versions[0].jobId = job; s.head = { mode: HeadMode.Continue, parentJobId: job };
    h.snap = s;
    render(<App d={d} />);
    await flush();
    expect(document.querySelector(".notice")).toBeNull();
    expect(screen.getByRole("link", { name: "see the job" }).getAttribute("href")).toBe(`https://explorer.imd.fun/jobs/${job}`);
  });
});

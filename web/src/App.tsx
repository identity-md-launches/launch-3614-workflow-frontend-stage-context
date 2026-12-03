import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, useConfig, useDisconnect, usePublicClient } from "wagmi";
import { getWalletClient } from "wagmi/actions";
import type { PublicClient } from "viem";
import { DEPLOYMENT_BLOCK, IPFS_GATEWAY, type Deployment } from "./config";
import { readSnapshot, readEnsCid, jobCid, readMintTxs, readNames } from "./chain";
import { fmtExact, remainder, shortAddr, type Snapshot, type Wish } from "./logic";
import { describeLogs, errorText, explain } from "./receipts";
import { ShortBalance, readImd } from "./imd";
import { firstProofText, headProof, proofDocument, type HeadProof } from "./proof";
import { sendCall, type Call } from "./send";
import { armSound, pop, readSoundPref, writeSoundPref } from "./sound";
import { ConnectSheet } from "./ConnectSheet";
import { ANYONE, Chat, Progress, type Line, type Pending, type WalletState } from "./Chat";
import { About } from "./About";
import { WalletView } from "./WalletView";

type View = "chat" | "about" | "wallet" | null;
const PHONE = "(max-width: 639px)";
const isPhone = () => typeof matchMedia === "function" && matchMedia(PHONE).matches;
const POLL_MS = 15000;

export function App({ d }: { d: Deployment }) {
  const client = usePublicClient({ chainId: d.chain.id }) as PublicClient;
  const { address, chainId, isConnected, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const config = useConfig();
  const [phone, setPhone] = useState(isPhone);
  const [view, setView] = useState<View>(() => (isPhone() ? null : "chat"));
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [txs, setTxs] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string | null>>({});
  const [ensCid, setEnsCid] = useState<string | null | undefined>(undefined);
  const [shown, setShown] = useState<number | null>(null); // index into versions; null = the live ENS site
  const [cids, setCids] = useState<Record<string, string | null>>({});
  const [connectOpen, setConnectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [draft, setDraft] = useState("");
  const [amountText, setAmountText] = useState("0.1");
  const [sound, setSoundState] = useState(readSoundPref);
  const [switching, setSwitching] = useState(false);
  // The connected wallet's IMD on the contract's chain (Ethereum), read with every refresh.
  const [imdBalance, setImdBalance] = useState<bigint | null>(null);
  // Where the chat scrolls next: the open batch at the bottom or a version's line. Not stored: every load starts at the bottom.
  const [jump, setJump] = useState<{ to: "bottom" | bigint; n: number }>({ to: "bottom", n: 0 });
  const jumpTo = (to: "bottom" | bigint) => setJump((j) => ({ to, n: j.n + 1 }));
  const seen = useRef<Set<string> | null>(null);
  const mine = useRef<Set<string>>(new Set());
  const logFrom = useRef<bigint>(DEPLOYMENT_BLOCK);
  const wrongChain = isConnected && chainId !== d.chain.id;
  const walletState: WalletState = !isConnected ? "disconnected" : wrongChain ? "wrong-chain" : "ready";
  const explorer = d.network.explorer.replace(/\/$/, "");
  const contractUrl = `${explorer}/address/${d.changeme.address}`;
  const chainName = d.network.name.toLowerCase();
  const fail = (e: unknown) => setLine({ kind: "err", ...explain(e, chainName) });

  useEffect(() => {
    const m = matchMedia(PHONE);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    const arm = () => armSound();
    addEventListener("pointerdown", arm, { once: true });
    addEventListener("keydown", arm, { once: true });
    return () => { m.removeEventListener("change", on); removeEventListener("pointerdown", arm); removeEventListener("keydown", arm); };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await readSnapshot(client, d);
      setSnap(s);
      setLoadError(null);
      const ids = s.rounds.flatMap((r) => r.wishes.map((w) => w.tokenId.toString()));
      if (seen.current) { if (ids.some((id) => !seen.current!.has(id) && !mine.current.has(id))) pop("other"); }
      seen.current = new Set(ids);
      const addrs = [...new Set(s.rounds.flatMap((r) => r.wishes.map((w) => w.contributor.toLowerCase())))];
      setNames((old) => {
        const missing = addrs.filter((a) => !(a in old));
        if (missing.length) readNames(client, missing).then((n) => setNames((o) => ({ ...o, ...n })));
        return old;
      });
      readMintTxs(client, d, logFrom.current).then(({ txs: t, next }) => { logFrom.current = next; setTxs((o) => ({ ...o, ...t })); }, () => {});
    } catch (e) { setLoadError(`could not read the contract: ${errorText(e)}`); }
  }, [client, d]);

  // Every 15 seconds while the tab is visible; at once when it becomes visible again.
  useEffect(() => {
    refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, POLL_MS);
    const vis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [refresh]);
  const readBalance = useCallback(async () => {
    if (!address) return setImdBalance(null);
    try { setImdBalance((await readImd(client, d.imd.address, address, d.changeme.address)).balance); } catch { /* keep the last value */ }
  }, [address, client, d]);
  useEffect(() => { setImdBalance(null); readBalance(); }, [readBalance]);
  useEffect(() => { if (snap) readBalance(); }, [snap]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { readEnsCid(client).then(setEnsCid, () => setEnsCid(null)); }, [client]);
  useEffect(() => { if (address && !(address.toLowerCase() in names)) readNames(client, [address]).then((n) => setNames((o) => ({ ...o, ...n }))); }, [address, client, names]);

  const versions = snap?.versions ?? [];
  const sel = shown === null ? null : versions[shown] ?? null;
  useEffect(() => {
    if (!sel?.jobId || sel.jobId in cids) return;
    jobCid(sel.jobId).then((c) => setCids((m) => ({ ...m, [sel.jobId]: c })), () => setCids((m) => ({ ...m, [sel.jobId]: null })));
  }, [sel, cids]);
  const frameCid = sel ? (sel.jobId ? cids[sel.jobId] ?? null : null) : ensCid ?? null;

  useEffect(() => { if (!isConnected && view === "wallet") setView("chat"); }, [isConnected, view]);
  // Escape closes the side panel (the connect sheet handles its own Escape first).
  useEffect(() => {
    if (!view || connectOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setView(null); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [view, connectOpen]);

  async function switchChain() {
    if (!connector) return;
    setSwitching(true);
    const provider = (await connector.getProvider()) as { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
    const params = [{ chainId: d.walletAddChain.chainId }];
    try {
      await provider.request({ method: "wallet_switchEthereumChain", params });
    } catch (e: any) {
      const unknown = e?.code === 4902 || e?.data?.originalError?.code === 4902 || /unrecognized|unknown chain|not added|4902/i.test(e?.message ?? "");
      if (!unknown) fail(e);
      else {
        try {
          await provider.request({ method: "wallet_addEthereumChain", params: [d.walletAddChain] });
          await provider.request({ method: "wallet_switchEthereumChain", params });
        } catch (e2) { fail(e2); }
      }
    }
    setSwitching(false);
  }

  async function run(call: Call, hooks: Parameters<typeof sendCall>[5] = {}) {
    if (!address) throw new Error("connect a wallet first.");
    const wallet = await getWalletClient(config, { chainId: d.chain.id, account: address });
    return sendCall(client as any, wallet as any, { imd: d.imd.address, changeme: d.changeme }, address, call, hooks);
  }

  /**
   * A wish: approve, sign, then the bubble appears dashed at once and turns solid when mined.
   * `amount` is what the visitor saw on the button or typed. It never exceeds what the open batch still
   * needs: if the batch moved since (a wish arrived, the price changed) nothing is sent and the new
   * amount shows.
   */
  async function wish(amount: bigint, now: boolean) {
    if (!address || !isConnected) return setConnectOpen(true);
    if (wrongChain) return setLine({ kind: "err", text: `switch your wallet to ${d.network.name.toLowerCase()} first.` });
    const text = draft;
    setBusy(true);
    setLine({ kind: "step", text: "reading the batch…" });
    const key = `p${Date.now()}`;
    let proofNote: string | null = null;
    try {
      // The guard: send now pays exactly what the batch still needs; join pays at most that.
      const check = (fresh: Snapshot | null) => {
        if (fresh) setSnap(fresh);
        const open = fresh?.rounds.find((r) => r.id === fresh.openRound);
        if (!fresh || !open || !fresh.price) throw new Error("the build price is unavailable right now.");
        const rest = remainder(fresh)!;
        if (now ? amount !== rest : amount > rest) throw new Error(`the batch changed: it now needs ${fmtExact(rest)} imd. check the amount and send again.`);
        return [text, amount, fresh.price, fresh.openRound, BigInt(open.wishCount), []];
      };
      const fresh = await readSnapshot(client, d).catch(() => snap);
      let args = check(fresh);
      const pay = amount;
      // The balance first: with too little IMD on Ethereum nothing is asked for, not even an approval or the proof.
      const held = await readImd(client, d.imd.address, address, d.changeme.address);
      setImdBalance(held.balance);
      if (held.balance < pay) throw new ShortBalance(held.balance, pay);
      // A wish that fills the batch while the head still needs its proof: the proof goes first, then the wish.
      const hp = now ? headProof(fresh) : null;
      if (hp?.kind === "needs") {
        const first = firstProofText(hp.v);
        setLine({ kind: "step", text: first });
        try {
          await prove(hp, (t) => setLine({ kind: "step", text: t === "confirm in your wallet." ? `${first} confirm the proof in your wallet.` : first }));
          proofNote = null;
        } catch (e) {
          // Declined (or refused): the wish still goes; the full batch then waits for the proof.
          proofNote = `your wish is in. the full batch waits for version ${hp.v}'s proof.`;
          if (!/declined/.test(errorText(e))) proofNote += ` the proof was not recorded: ${errorText(e, chainName)}`;
        }
        const again = await readSnapshot(client, d).catch(() => null);
        if (!again) throw new Error("could not read the batch again after the proof, so the wish was not sent. send again.");
        args = check(again);
      }
      const out = await run({ functionName: "contributeTo", args, approve: pay }, {
        // The approval prompt can stay open while a wish lands or the price drops: read again before the second prompt.
        approved: async () => {
          const again = await readSnapshot(client, d).catch(() => null);
          if (!again) throw new Error("could not read the batch again after the approval, so nothing else was sent. send again.");
          return check(again);
        },
        step: (t) => setLine({ kind: "step", text: t }),
        signed: (hash) => { setDraft(""); setPending((ps) => [...ps, { key, text, amount: pay, hash }]); setLine({ kind: "step", text: "sending…" }); },
      });
      const minted = out.events.find((e) => e.eventName === "ReceiptMinted");
      const tokenId: bigint | undefined = minted?.args.tokenId;
      if (tokenId !== undefined) {
        mine.current.add(tokenId.toString());
        setTxs((o) => ({ ...o, [tokenId.toString()]: out.hash }));
        setPending((ps) => ps.map((x) => (x.key === key ? { ...x, tokenId } : x)));
      }
      pop("mine");
      setLine(proofNote ? { kind: "step", text: proofNote } : null);
      refresh();
    } catch (e) {
      setPending((ps) => ps.filter((x) => x.key !== key));
      setDraft(text);
      fail(e);
    } finally { setBusy(false); readBalance(); }
  }

  /**
   * proveJob(attemptId, the exact result document): the document comes from the settlement event's
   * address through the IPFS gateway, its hash is checked, the call is checked with the contract
   * (simulated) and only then signed. Gas only: nothing is approved or paid.
   */
  async function prove(hp: HeadProof, step: (t: string) => void) {
    step(`fetching version ${hp.v}'s result document…`);
    const bytes = await proofDocument(client as any, d.changeme.address, hp);
    return run({ functionName: "proveJob", args: [hp.attemptId, bytes] }, { step });
  }

  async function recordProof() {
    const hp = headProof(snap);
    if (!hp || hp.kind !== "needs") return;
    if (!address || !isConnected) return setConnectOpen(true);
    if (wrongChain) return setLine({ kind: "err", text: `switch your wallet to ${chainName} first.` });
    setBusy(true);
    try {
      const out = await prove(hp, (t) => setLine({ kind: "step", text: t }));
      setLine({ kind: "step", text: describeLogs(out.events).lines.join(" ") });
    } catch (e) { fail(e); }
    finally { setBusy(false); refresh(); }
  }

  async function action(call: Call, done?: () => void) {
    if (!isConnected) return setConnectOpen(true);
    setBusy(true);
    try {
      const out = await run(call, { step: (t) => setLine({ kind: "step", text: t }) });
      setLine({ kind: "step", text: describeLogs(out.events).lines.join(" ") });
      done?.();
    } catch (e) { fail(e); }
    finally { setBusy(false); refresh(); }
  }

  const toggle = (v: Exclude<View, null>) => setView((cur) => (cur === v ? null : v));
  // Step through versions with the arrows; the chat follows to that version's line.
  const step = (next: number | null) => { setShown(next); jumpTo(BigInt(next === null ? versions.length : next + 1)); };
  // "version N built" in the chat shows that version on the left (on a phone the sheet closes so it can be seen).
  const pickVersion = (v: bigint) => { const i = Number(v) - 1; setShown(i >= versions.length - 1 ? null : i); if (phone) setView(null); };
  // "wishes" returns the chat to the open batch at the bottom; when it is already there it closes the panel.
  const wishes = () => {
    const log = document.querySelector(".log");
    const atBottom = !log || log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    if (view === "chat" && atBottom && shown === null) return setView(null);
    setShown(null);
    setView("chat");
    jumpTo("bottom");
  };
  const close = () => setView(null);
  const head = (extra?: React.ReactNode, label = "close the panel") => (
    <div className="view-head">
      {extra}
      <button type="button" className="x" aria-label={label} onClick={close}>×</button>
    </div>
  );
  const walletName = address ? names[address.toLowerCase()] ?? shortAddr(address) : "";
  // On a phone a long ens name would push the bar past the edge; the bar shows 0x1234…abcd and the wallet view keeps the full name.
  const barWallet = address && phone && walletName.length > 14 ? shortAddr(address) : walletName;
  // At 320 the version text ("2/2") only fits beside a wallet label of up to 10 characters; past that, or with "switch network", the bar is crowded.
  const crowded = phone && isConnected && (wrongChain || barWallet.length > 10);
  const count = versions.length;
  const vNum = shown === null ? count : shown + 1;

  return (
    <div className={`app${view ? " open" : ""}${phone ? " phone" : ""}`}>
      <header className={`bar${crowded ? " crowded" : ""}`}>
        <span className="brand">changeme</span>
        {count > 0 ? (
          <div className="versions" role="group" aria-label="versions">
            <button type="button" className="arrow" aria-label="older version" disabled={shown === 0 || (shown === null && count < 2)} onClick={() => step(shown === null ? Math.max(0, count - 2) : Math.max(0, shown - 1))}>‹</button>
            <span className="vlabel num" aria-live="polite">
              <span className={phone ? "sr-only" : undefined}>{`version ${vNum} of ${count}`}</span>
              {phone && <span aria-hidden="true">{`${vNum}/${count}`}</span>}
            </span>
            <button type="button" className="arrow" aria-label="newer version" disabled={shown === null} onClick={() => step(shown === null || shown >= count - 2 ? null : shown + 1)}>›</button>
          </div>
        ) : !phone && <span className="versions vlabel">no version yet</span>}
        <nav className="bar-right" aria-label="panels">
          <button type="button" className={`btn${view === "about" ? " on" : ""}`} aria-pressed={view === "about"} aria-label="what is this" onClick={() => toggle("about")}>?</button>
          {!phone && <button type="button" className={`btn${view === "chat" ? " on" : ""}`} aria-pressed={view === "chat"} onClick={wishes}>wishes</button>}
          {!isConnected ? <button type="button" className="btn" onClick={() => setConnectOpen(true)}>connect</button>
            : wrongChain ? <button type="button" className="btn btn-accent" onClick={switchChain} disabled={switching}>{switching ? "switching…" : phone ? "switch network" : `switch to ${d.network.name.toLowerCase()}`}</button>
            : <button type="button" className={`btn addr${view === "wallet" ? " on" : ""}`} aria-pressed={view === "wallet"} onClick={() => toggle("wallet")}>{barWallet}</button>}
        </nav>
      </header>
      <main className="stage">
        {frameCid ? (
          <iframe key={frameCid} className="frame" title={sel ? `version ${sel.v} of the site` : "the site the swarm last built"} src={`${IPFS_GATEWAY}${frameCid}/`}
            sandbox="allow-scripts" referrerPolicy="no-referrer" loading="eager" />
        ) : (
          <div className="canvas">
            <h1 className="display">this site is ____</h1>
            <p>{ensCid === undefined && !sel ? "looking up the current version…" : sel ? "this version has no site to show yet."
              : <>nobody has changed it yet. anyone can: <button type="button" className="linkish" onClick={() => { setView("chat"); jumpTo("bottom"); }}>add a wish</button>.</>}</p>
          </div>
        )}
      </main>
      {phone && !view && (
        <div className="minibar">
          <Progress snap={snap} short />
          <button type="button" className="btn btn-accent" onClick={() => { setView("chat"); jumpTo("bottom"); }}>add a wish</button>
        </div>
      )}
      <aside id="panel" className="panel" hidden={!view}>
        {view === "chat" && (
          <Chat snap={snap} loadError={loadError} txs={txs} names={names} account={address} explorer={explorer} pending={pending}
            draft={draft} setDraft={setDraft} amountText={amountText} setAmountText={setAmountText} line={line} busy={busy}
            wallet={walletState} chainName={d.network.name}
            onJoin={(a, now) => wish(a, now)} onConnect={() => setConnectOpen(true)}
            balance={isConnected ? imdBalance : null} proof={headProof(snap)} onProve={recordProof} contractUrl={contractUrl}
            phone={phone} shownVersion={shown === null ? null : BigInt(shown + 1)} jump={jump} onPickVersion={pickVersion}
            head={<>{head(<Progress snap={snap} short={phone} />)}<p className="anyone">{ANYONE}</p></>} />
        )}
        {view === "about" && <About contractUrl={contractUrl} sound={sound} setSound={(on) => { writeSoundPref(on); setSoundState(on); }} head={head(<h2 className="h grow">?</h2>)} />}
        {view === "wallet" && address && (
          <WalletView title={walletName} snap={snap} account={address} txs={txs} explorer={explorer} busy={busy}
            onRefund={(w: Wish) => action({ functionName: "refund", args: [w.tokenId] })}
            onShowVersion={(v) => setShown(Number(v) - 1 >= versions.length - 1 ? null : Number(v) - 1)}
            onDisconnect={() => { disconnect(); setView("chat"); }}
            head={(extra) => head(<><p className="h grow addr">{walletName}</p>{extra}</>)} />
        )}
      </aside>
      <ConnectSheet open={connectOpen} onClose={useCallback(() => setConnectOpen(false), [])} />
    </div>
  );
}

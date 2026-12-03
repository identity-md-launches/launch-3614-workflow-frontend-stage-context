import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { parseUnits, type Hash } from "viem";
import { checkWish, fmt, fmtExact, progressLine, remainder, roundDivider, shortAddr, MAX_WISH, MIN_ENTRY, RoundState, type Snapshot, type Wish } from "./logic";
import { EXPLORER_JOBS } from "./config";
import { balanceText } from "./imd";
import { deadlineText, lateText, needsText, type HeadProof } from "./proof";

export type Pending = { key: string; text: string; amount: bigint; hash?: Hash; tokenId?: bigint };
/** The status line: plain text, an optional link (e.g. "get imd") and the raw code behind "details". */
export type Line = { kind: "step" | "err"; text: string; link?: { href: string; text: string }; details?: string } | null;
export type WalletState = "disconnected" | "wrong-chain" | "ready";

export const INTRO = [
  "this site is owned by a contract, not a person.",
  "anyone can change it with a wish. from 0.1 imd you join a batch. it goes out when it reaches the price of one build ({price} imd today). pay what is still missing and it goes out now. every wish mints a change nft.",
  "the page on the left is built by strangers. never connect a wallet inside it.",
];

export const parseAmount = (s: string): bigint | null => {
  try { return /^\d*\.?\d{0,18}$/.test(s) && s !== "" && s !== "." ? parseUnits(s, 18) : null; } catch { return null; }
};

export type ChatProps = {
  snap: Snapshot | null;
  loadError: string | null;
  txs: Record<string, string>;
  names: Record<string, string | null>;
  account?: string;
  explorer: string;
  pending: Pending[];
  draft: string;
  setDraft: (s: string) => void;
  amountText: string;
  setAmountText: (s: string) => void;
  line: Line;
  busy: boolean;
  wallet: WalletState;
  chainName: string;
  /** One path for both buttons: contributeTo with `amount`, approving exactly `amount`. `now` is true when it fills the batch. */
  onJoin: (amount: bigint, now: boolean) => void;
  onConnect: () => void;
  head: React.ReactNode;
  /** Phone layout: short labels ("send · 0.4 imd"), a one-line wish box. */
  phone?: boolean;
  /** The version shown on the left; null is the latest. Its line in the chat is marked. */
  shownVersion?: bigint | null;
  /** Where the chat should scroll: the open batch at the bottom, or a version's line. `n` changes on every request. */
  jump?: { to: "bottom" | bigint; n: number };
  onPickVersion?: (v: bigint) => void;
  /** The connected wallet's IMD on the contract's chain; shown under the buttons. Undefined while unknown or disconnected. */
  balance?: bigint | null;
  /** The head's proof state: a line at the top of the chat while it needs proof or can no longer get one. */
  proof?: HeadProof | null;
  onProve?: () => void;
  contractUrl?: string;
};

/** One line at the top of the chat about the head's proof: record it (with its deadline) or, past the day, say a retry is needed. */
export function ProofNotice({ proof, onProve, busy, contractUrl }: { proof: HeadProof; onProve?: () => void; busy?: boolean; contractUrl?: string }) {
  if (proof.kind === "late") {
    return (
      <p className="notice small late" role="status">
        {lateText(proof.v)} {contractUrl && <a href={contractUrl} target="_blank" rel="noreferrer">see the contract</a>}
      </p>
    );
  }
  const iso = new Date(Number(proof.deadline) * 1000).toISOString();
  return (
    <div className="notice small" role="status">
      <p>{needsText(proof.v)}</p>
      <div className="notice-row">
        <button type="button" className="btn btn-accent" disabled={busy} onClick={onProve}>record proof</button>
        <span className="muted num">deadline <time dateTime={iso}>{deadlineText(proof.deadline)}</time></span>
      </div>
    </div>
  );
}

/** The one fixed quiet line under the progress line. */
export const ANYONE = "anyone can change this site. add your wish below.";
const WISH_LINES = 3;

export function Progress({ snap, short }: { snap: Snapshot | null; short?: boolean }) {
  const p = progressLine(snap);
  return (
    <div className="progress">
      <div className="meter" role="progressbar" aria-label="batch funding" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.pct)}>
        <div className="meter-fill" style={{ width: `${p.pct}%` }} />
      </div>
      <p className="small num line1">{short ? p.short : p.text}</p>
    </div>
  );
}

function Msg({ who, mine, text, meta, sending }: { who: string; mine?: boolean; text: string; meta: React.ReactNode; sending?: boolean }) {
  return (
    <li className={`msg${mine ? " mine" : ""}${sending ? " sending" : ""}`}>
      <p className="who small">{who}</p>
      <p className="bubble">{text}</p>
      {meta && <p className="meta small num">{meta}</p>}
    </li>
  );
}

export function Chat(p: ChatProps) {
  const ids = { wish: useId(), help: useId(), amount: useId(), fine: useId(), count: useId() };
  const log = useRef<HTMLOListElement>(null);
  const spacer = useRef<HTMLLIElement>(null);
  const stick = useRef(true);
  const s = p.snap;
  const price = s?.price ?? null;
  const check = checkWish(p.draft);
  // What the open batch still needs: "send now" pays exactly this, and "join" may not go above it.
  const rest = remainder(s);
  const amount = parseAmount(p.amountText);
  const amountOk = amount !== null && amount >= MIN_ENTRY && (rest === null || amount <= rest);
  const fills = amountOk && rest !== null && amount === rest;
  // The amount box never holds more than the remainder: typing past it, or a wish arriving, brings it down.
  // When the box brings a typed amount down, the status line says why (it is announced: role="status").
  const [capped, setCapped] = useState(false);
  const setAmount = (t: string) => {
    const v = parseAmount(t);
    const over = v !== null && rest !== null && v > rest;
    setCapped(over);
    p.setAmountText(over ? fmtExact(rest!) : t);
  };
  useEffect(() => {
    const v = parseAmount(p.amountText);
    if (v !== null && rest !== null && v > rest) p.setAmountText(fmtExact(rest));
  }, [rest]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !!s && !!price && rest !== null && !p.busy && p.wallet !== "wrong-chain";
  const me = p.account?.toLowerCase();
  // One continuous history: every batch oldest first, the open batch always last, at the bottom.
  const isOpenRound = (r: { id: bigint; state: RoundState }) => !!s && r.state === RoundState.Open && r.id === s.openRound;
  const rounds = s ? [...s.rounds].sort((a, b) => (isOpenRound(a) !== isOpenRound(b) ? (isOpenRound(a) ? 1 : -1) : a.id < b.id ? -1 : 1)) : [];
  const known = new Set(rounds.flatMap((r) => r.wishes.map((w) => w.tokenId.toString())));
  const pending = p.pending.filter((x) => x.tokenId === undefined || !known.has(x.tokenId.toString()));
  const count = known.size + pending.length + (s ? 1 : 0);

  // The open batch sits at the bottom. On load, on every sheet open and on "wishes" the chat lands there with the newest
  // wish fully visible; a spacer under it keeps the top edge from cutting a bubble in half. Afterwards it follows new
  // bubbles only while the reader is already at the bottom.
  const toBottom = useCallback(() => {
    const el = log.current, sp = spacer.current;
    if (!el || !sp) return;
    sp.style.display = "none";
    el.scrollTop = el.scrollHeight;
    if (el.scrollHeight <= el.clientHeight) return;
    const top = el.getBoundingClientRect().top;
    for (const c of Array.from(el.children)) {
      if (c === sp) break;
      const r = c.getBoundingClientRect();
      if (r.bottom <= top + 1) continue;
      if (r.top < top - 1) {
        const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
        sp.style.height = `${Math.max(0, Math.ceil(r.bottom - top) - gap)}px`;
        sp.style.display = "block";
        el.scrollTop = el.scrollHeight;
      }
      break;
    }
    stick.current = true;
  }, []);
  const toVersion = useCallback((v: bigint) => {
    const el = log.current;
    const li = el?.querySelector<HTMLElement>(`[data-version="${v}"]`);
    if (!el || !li) return;
    // The line sits near the bottom of the view with its batch's wishes above it.
    el.scrollTop = Math.max(0, el.scrollTop + li.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom + 12);
    stick.current = false;
  }, []);
  useLayoutEffect(() => { if (stick.current) toBottom(); }, [count, pending.map((x) => x.hash ?? "").join(), toBottom]);
  useLayoutEffect(() => {
    if (!p.jump) return;
    if (p.jump.to === "bottom") toBottom(); else toVersion(p.jump.to);
  }, [p.jump?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    const on = () => { stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; };
    el.addEventListener("scroll", on, { passive: true });
    // The log shrinks when the wish box grows or the phone keyboard opens; stay at the bottom if already there.
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight; }) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", on); ro?.disconnect(); };
  }, []);

  // The wish box is one line on a phone (two on a desktop) and grows to three lines while typing.
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = box.current;
    if (!t) return;
    // Empty: the rows attribute sets the height and the placeholder does not stretch it.
    if (!p.draft) { t.style.height = ""; t.style.overflowY = "hidden"; return; }
    t.style.height = "auto";
    const cs = getComputedStyle(t);
    const line = parseFloat(cs.lineHeight) || 22;
    const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    const max = line * WISH_LINES + pad + border;
    const want = t.scrollHeight + border;
    t.style.height = `${Math.min(max, want)}px`;
    t.style.overflowY = want > max + 1 ? "auto" : "hidden";
  }, [p.draft, p.phone]);

  const who = (a: string) => p.names[a.toLowerCase()] ?? shortAddr(a);
  const meta = (w: Wish) => {
    const tx = p.txs[w.tokenId.toString()];
    const text = `change #${w.tokenId} · ${fmt(w.paid)} imd${w.cancelled ? (w.remaining === 0n ? " · refunded" : " · left out") : ""}`;
    return tx ? <a href={`${p.explorer}/tx/${tx}`} target="_blank" rel="noreferrer">{text}</a> : text;
  };
  const act = (fn: () => void) => () => { if (p.wallet === "disconnected") p.onConnect(); else fn(); };
  const blocker = !s ? (p.loadError ?? "reading the contract…")
    : !price ? "the build price is unavailable right now, so wishes are paused."
    : p.wallet === "wrong-chain" ? `switch your wallet to ${p.chainName.toLowerCase()} in the bar to send.` : "";
  const restText = rest !== null ? fmtExact(rest) : "…";
  const capNote = capped && fills ? `${restText} imd is all this batch still needs.` : "";
  const msgLine = p.line?.text || (check.message ? check.message : amountOk ? blocker || capNote : "join with at least 0.1 imd.");
  const lineErr = p.line?.kind === "err" || !!check.message || !amountOk;

  return (
    <section className="view chat" aria-label="wishes">
      {p.head}
      {p.proof && <ProofNotice proof={p.proof} onProve={p.onProve} busy={p.busy} contractUrl={p.contractUrl} />}
      <ol className="log" ref={log} aria-label="wishes, oldest first" aria-live="polite" aria-relevant="additions">
        {INTRO.map((t, i) => <Msg key={`intro${i}`} who="changeme" text={t.replace("{price}", price ? fmt(price) : "…")} meta={null} />)}
        {rounds.map((r) => {
          const div = roundDivider(r, s!);
          const built = r.state === RoundState.Built && r.version > 0n;
          const latest = built && r.version === BigInt(s!.versions.length);
          const on = built && (p.shownVersion === r.version || (p.shownVersion == null && latest));
          const isOpen = isOpenRound(r);
          // "version N built" is a button: it shows that version on the left.
          const label = built && p.onPickVersion
            ? <><button type="button" className="linkish" aria-pressed={on} onClick={() => p.onPickVersion!(r.version)}>{`version ${r.version} built`}</button>{div.text.slice(`version ${r.version} built`.length)}</>
            : div.text;
          const line = (
            <li key={`d${r.id}`} className={`divider ${div.tone}${on ? " sel" : ""}`} data-version={built ? r.version.toString() : undefined} data-open={isOpen || undefined}>
              <span>{label}{div.jobId && <> · <a href={`${EXPLORER_JOBS}${div.jobId}`} target="_blank" rel="noreferrer">see the job</a></>}</span>
            </li>
          );
          const msgs = r.wishes.map((w) => <Msg key={w.tokenId.toString()} who={who(w.contributor)} mine={!!me && w.contributor.toLowerCase() === me} text={w.wish} meta={meta(w)} />);
          if (!r.wishes.length && !isOpen) return null;
          return isOpen ? [line, ...msgs] : [...msgs, line];
        })}
        {pending.map((x) => (
          <Msg key={x.key} who={p.names[me ?? ""] ?? (me ? shortAddr(me) : "you")} mine sending={x.tokenId === undefined} text={x.text}
            meta={x.tokenId === undefined ? "sending…" : x.hash ? <a href={`${p.explorer}/tx/${x.hash}`} target="_blank" rel="noreferrer">{`change #${x.tokenId} · ${fmt(x.amount)} imd`}</a> : `change #${x.tokenId} · ${fmt(x.amount)} imd`} />
        ))}
        <li ref={spacer} className="spacer" aria-hidden="true" style={{ display: "none" }} />
      </ol>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (ready && check.ok && amountOk && amount) act(() => p.onJoin(amount, fills))(); }}>
        <label htmlFor={ids.wish} className="sr-only">your wish</label>
        <div className="wishbox">
          <textarea id={ids.wish} ref={box} value={p.draft} rows={p.phone ? 1 : 2} maxLength={MAX_WISH + 20} spellCheck={false} autoCapitalize="none" autoComplete="off"
            placeholder="your wish for this site, e.g. make the background a sunset" aria-describedby={`${ids.count} ${ids.help} ${ids.fine}`} aria-invalid={!!check.message}
            onChange={(e) => p.setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <span id={ids.count} className="count num" aria-label={`${p.draft.length} of ${MAX_WISH} characters`}>{p.draft.length}/{MAX_WISH}</span>
        </div>
        <div className="actions">
          <label htmlFor={ids.amount} className="sr-only">{`amount to join with, in imd, from 0.1 to ${restText}`}</label>
          <input id={ids.amount} className="amount num" inputMode="decimal" value={p.amountText} aria-invalid={!amountOk} autoComplete="off"
            onChange={(e) => setAmount(e.target.value.replace(",", "."))} />
          <button type="submit" className="btn" aria-label={`join · ${amountOk ? fmtExact(amount!) : "0.1"} imd`} disabled={!ready || !check.ok || !amountOk}>join</button>
          <button type="button" className="btn btn-accent" aria-label={`send now · ${restText} imd`} disabled={!ready || !check.ok} onClick={act(() => p.onJoin(rest!, true))}>{p.phone ? "send" : "send now"} · {restText} imd</button>
        </div>
        {p.account && p.balance != null && <p className="small muted num balance">{balanceText(p.balance, p.chainName)}</p>}
        <div id={ids.help} className={`small status-line ${lineErr ? "err" : "muted"}`} role="status">{msgLine || null}
          {p.line?.link && <> <a href={p.line.link.href} target="_blank" rel="noreferrer">{p.line.link.text}</a></>}
          {p.line?.details && <details className="raw"><summary>details</summary><code>{p.line.details}</code></details>}
        </div>
        <p id={ids.fine} className="fine muted">exact approval. a batch fails if one wish is refused.</p>
      </form>
    </section>
  );
}

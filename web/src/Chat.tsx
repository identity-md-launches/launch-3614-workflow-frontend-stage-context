import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { parseUnits, type Hash } from "viem";
import { checkWish, fmt, progressLine, roundDivider, shortAddr, when, MAX_WISH, MIN_ENTRY, RoundState, type Offer, type Snapshot, type Wish } from "./logic";
import { EXPLORER_JOBS } from "./config";

export type Pending = { key: string; text: string; amount: bigint; hash?: Hash; tokenId?: bigint };
export type Line = { kind: "step" | "err"; text: string } | null;
export type WalletState = "disconnected" | "wrong-chain" | "ready";

export const INTRO = [
  "this site is owned by a contract, not a person.",
  "anyone can change it with a wish. {price} imd sends yours now. from 0.1 you join a batch that goes out when it is full. every wish mints a change nft.",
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
  offers: Offer[];
  onJoin: (amount: bigint) => void;
  onSendNow: () => void;
  onConnect: () => void;
  onOffer: (o: Offer) => void;
  head: React.ReactNode;
};

export function Progress({ snap }: { snap: Snapshot | null }) {
  const p = progressLine(snap);
  return (
    <div className="progress">
      <div className="meter" role="progressbar" aria-label="batch funding" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.pct)}>
        <div className="meter-fill" style={{ width: `${p.pct}%` }} />
      </div>
      <p className="small num line1">{p.text}</p>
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
  const ids = { wish: useId(), help: useId(), amount: useId(), fine: useId() };
  const log = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  const s = p.snap;
  const price = s?.price ?? null;
  const check = checkWish(p.draft);
  const amount = parseAmount(p.amountText);
  const amountOk = amount !== null && amount >= MIN_ENTRY;
  const ready = !!s && !!price && !p.busy && p.wallet !== "wrong-chain";
  const me = p.account?.toLowerCase();
  const rounds = s ? [...s.rounds].sort((a, b) => (a.id < b.id ? -1 : 1)) : [];
  const known = new Set(rounds.flatMap((r) => r.wishes.map((w) => w.tokenId.toString())));
  const pending = p.pending.filter((x) => x.tokenId === undefined || !known.has(x.tokenId.toString()));
  const count = known.size + pending.length + (s ? 1 : 0);

  // Scrolled to the bottom on load; afterwards it follows new bubbles only when the reader is already at the bottom.
  useLayoutEffect(() => { const el = log.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [count, pending.map((x) => x.hash ?? "").join()]);
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    const on = () => { stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; };
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);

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
  const msgLine = p.line?.text || (check.message ? check.message : amountOk ? blocker : "join with at least 0.1 imd.");
  const lineErr = p.line?.kind === "err" || !!check.message || !amountOk;

  return (
    <section className="view chat" aria-label="wishes">
      {p.head}
      <ol className="log" ref={log} aria-label="wishes, oldest first" aria-live="polite" aria-relevant="additions">
        {INTRO.map((t, i) => <Msg key={`intro${i}`} who="changeme" text={t.replace("{price}", price ? fmt(price) : "the live price in")} meta={null} />)}
        {rounds.map((r) => {
          const div = roundDivider(r, s!);
          const line = (
            <li key={`d${r.id}`} className={`divider ${div.tone}`}>
              <span>{div.text}{div.jobId && <> · <a href={`${EXPLORER_JOBS}${div.jobId}`} target="_blank" rel="noreferrer">see the job</a></>}</span>
            </li>
          );
          const msgs = r.wishes.map((w) => <Msg key={w.tokenId.toString()} who={who(w.contributor)} mine={!!me && w.contributor.toLowerCase() === me} text={w.wish} meta={meta(w)} />);
          const isOpen = r.state === RoundState.Open && r.id === s!.openRound;
          if (!r.wishes.length && !isOpen) return null;
          return isOpen ? [line, ...msgs] : [...msgs, line];
        })}
        {pending.map((x) => (
          <Msg key={x.key} who={p.names[me ?? ""] ?? (me ? shortAddr(me) : "you")} mine sending={x.tokenId === undefined} text={x.text}
            meta={x.tokenId === undefined ? "sending…" : x.hash ? <a href={`${p.explorer}/tx/${x.hash}`} target="_blank" rel="noreferrer">{`change #${x.tokenId} · ${fmt(x.amount)} imd`}</a> : `change #${x.tokenId} · ${fmt(x.amount)} imd`} />
        ))}
        {p.offers.map((o, i) => <OfferMsg key={`o${i}`} o={o} now={s?.now ?? 0n} price={price} disabled={p.busy || p.wallet !== "ready"} onClick={() => p.onOffer(o)} />)}
      </ol>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (ready && check.ok && amountOk && amount) act(() => p.onJoin(amount))(); }}>
        <label htmlFor={ids.wish} className="sr-only">your wish</label>
        <textarea id={ids.wish} value={p.draft} rows={2} maxLength={MAX_WISH + 20} spellCheck={false} autoCapitalize="none" autoComplete="off"
          placeholder="your wish, e.g. make the background a sunset" aria-describedby={`${ids.help} ${ids.fine}`} aria-invalid={!!check.message}
          onChange={(e) => p.setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <div className="row-between small">
          <label htmlFor={ids.amount} className="amount">join with
            <input id={ids.amount} className="num" inputMode="decimal" value={p.amountText} aria-invalid={!amountOk} autoComplete="off"
              onChange={(e) => p.setAmountText(e.target.value.replace(",", "."))} /> imd
          </label>
          <span className="num muted" aria-label={`${p.draft.length} of ${MAX_WISH} characters`}>{p.draft.length}/{MAX_WISH}</span>
        </div>
        <div className="actions">
          <button type="submit" className="btn" disabled={!ready || !check.ok || !amountOk}>join · {amountOk ? fmt(amount!) : "0.1"} imd</button>
          <button type="button" className="btn btn-accent" disabled={!ready || !check.ok} onClick={act(p.onSendNow)}>send now · {price ? fmt(price) : "…"} imd</button>
        </div>
        <p id={ids.help} className={`small status-line ${lineErr ? "err" : "muted"}`} role="status">{msgLine}</p>
        <p id={ids.fine} className="small muted">you approve the exact amount first. a batch can fail if one wish in it is refused; your share is then spent.</p>
      </form>
    </section>
  );
}

function OfferMsg({ o, now, price, disabled, onClick }: { o: Offer; now: bigint; price: bigint | null; disabled: boolean; onClick: () => void }) {
  const t: Record<Offer["kind"], [string, string]> = {
    dispatch: ["send the batch", o.kind === "dispatch" ? `${o.reason}. anyone can send it; no charge but gas.` : ""],
    fundShortfall: ["pay the gap", o.kind === "fundShortfall" ? `batch ${o.roundId} is full but ${fmt(o.shortfall)} imd short. pay it and it goes now (no nft). otherwise anyone can retire it ${when(o.retireAt, now)}.` : ""],
    retire: ["retire the batch", o.kind === "retire" ? `batch ${o.roundId} stayed short. retiring it lets the next batch go; its imd stays refundable.` : ""],
    prove: ["prove and send", o.kind === "prove" ? `version ${o.v} was built but its job is not on chain yet. the page checks the result against its hash, then you send the proof.` : ""],
    skip: ["skip, then send", o.kind === "skip" ? `${o.reason}. skipping is free; a second transaction sends the next batch.` : ""],
    retry: [`retry · ${price ? fmt(price) : "…"} imd`, o.kind === "retry" ? `${o.reason}. you pay the whole live price; no nft.` : ""],
    refund: ["refund", ""],
  };
  const [label, text] = t[o.kind];
  return (
    <li className="msg">
      <p className="who small">changeme</p>
      <div className="bubble offer"><p>{text}</p><button className="btn" disabled={disabled} onClick={onClick}>{label}</button></div>
    </li>
  );
}

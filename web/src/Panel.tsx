import { useId, useState } from "react";
import { parseUnits } from "viem";
import { checkWish, fmt, wishesToGo, when, MAX_WISH, MIN_ENTRY, RoundState, type Offer, type RoundView, type Snapshot } from "./logic";

export type Status = { kind: "info" | "ok" | "err"; lines: string[]; links?: { href: string; text: string }[] } | null;
export type WalletState = "disconnected" | "wrong-chain" | "ready";
export type PanelProps = {
  snap: Snapshot | null;
  loadError: string | null;
  nav: { title: string; canPrev: boolean; canNext: boolean; onPrev: () => void; onNext: () => void; round: RoundView | null; note?: string };
  wallet: WalletState;
  chainName: string;
  balance: bigint | null;
  busy: boolean;
  status: Status;
  offers: Offer[];
  onContribute: (wish: string, amount: bigint) => void;
  onOffer: (o: Offer) => void;
  onConnect: () => void;
};

const parseAmount = (s: string): bigint | null => { try { return /^\d*\.?\d{0,18}$/.test(s) && s !== "" && s !== "." ? parseUnits(s, 18) : null; } catch { return null; } };

export function Panel(p: PanelProps) {
  const [wish, setWish] = useState("");
  const [amountText, setAmountText] = useState("0.1");
  const ids = { wish: useId(), amount: useId(), wishHelp: useId(), amountHelp: useId() };
  const check = checkWish(wish);
  const amount = parseAmount(amountText);
  const s = p.snap;
  const open = s?.rounds.find((r) => r.id === s.openRound) ?? null;
  const price = s?.price ?? null;
  const avail = open?.available ?? 0n;
  const gap = price ? (price > avail ? price - avail : 0n) : null;
  const liveWishes = open ? open.wishes.filter((w) => !w.cancelled).length : 0;
  const pct = price && price > 0n ? Number((avail * 1000n) / price) / 10 : 0;
  const amountOk = amount !== null && amount >= MIN_ENTRY;
  const canSend = check.ok && !!price && !p.busy && p.wallet !== "wrong-chain" && !!s;
  const act = (amt: bigint) => (p.wallet === "disconnected" ? p.onConnect() : p.onContribute(wish, amt));
  const blocker = !s ? (p.loadError ? "" : "reading the contract…")
    : !price ? "the build price is unavailable right now, so wishes are paused."
    : p.wallet === "wrong-chain" ? `switch your wallet to ${p.chainName.toLowerCase()} in the bar to send.`
    : "";

  return (
    <div className="panel-body">
      <section className="block" aria-labelledby="batch-title">
        <h2 id="batch-title" className="h">the next rebuild</h2>
        {s && open ? (
          <>
            <div className="meter" role="progressbar" aria-label="batch funding" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(pct))}>
              <div className="meter-fill" style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <p className="num">{fmt(avail)} / {price ? fmt(price) : "?"} imd in batch {open.id.toString()} · {liveWishes} {liveWishes === 1 ? "wish" : "wishes"}</p>
            {gap !== null && <p>{gap === 0n ? "this batch is paid for. it goes to the swarm next." : `${fmt(gap)} imd to go: ${wishesToGo(gap)} more ${wishesToGo(gap) === 1n ? "wish" : "wishes"} at 0.1, or one at full price.`}</p>}
          </>
        ) : <p className="muted">{p.loadError ?? "reading the contract…"}</p>}
      </section>

      <form className="block" onSubmit={(e) => { e.preventDefault(); if (canSend && amountOk && amount) act(amount); }}>
        <label htmlFor={ids.wish} className="h">your wish</label>
        <textarea id={ids.wish} value={wish} rows={2} maxLength={MAX_WISH + 20} spellCheck={false} autoCapitalize="none" autoComplete="off"
          placeholder="make the background a sunset" aria-describedby={ids.wishHelp} aria-invalid={!!check.message}
          onChange={(e) => setWish(e.target.value)} />
        <p id={ids.wishHelp} className={`row-between small ${check.message ? "err" : "muted"}`}>
          <span>{check.message || "a-z, 0-9 and . , ! ? ' - : ; ( ) \""}</span><span className="num" aria-label={`${wish.length} of ${MAX_WISH} characters`}>{wish.length}/{MAX_WISH}</span>
        </p>
        <button type="button" className="btn btn-accent wide" disabled={!canSend} onClick={() => price && act(price)}>
          send now · {price ? fmt(price) : "?"} imd
        </button>
        <div className="join">
          <label htmlFor={ids.amount} className="sr-only">amount to join with, in imd</label>
          <input id={ids.amount} className="num" inputMode="decimal" value={amountText} aria-describedby={ids.amountHelp} aria-invalid={!amountOk}
            onChange={(e) => setAmountText(e.target.value.replace(",", "."))} />
          <button type="submit" className="btn" disabled={!canSend || !amountOk}>join the batch</button>
        </div>
        <p id={ids.amountHelp} className={`small ${amountOk ? "muted" : "err"}`}>{amountOk ? "you approve the exact amount first. each wish mints a change nft." : "join with at least 0.1 imd."}</p>
        {blocker && <p className="small muted">{blocker}</p>}
        {p.wallet === "ready" && p.balance !== null && <p className="small muted num">your balance: {fmt(p.balance)} imd</p>}
      </form>

      <div className="status" role="status" aria-live="polite">
        {p.status && (
          <div className={`block note ${p.status.kind}`}>
            {p.status.lines.map((l, i) => <p key={i}>{l}</p>)}
            {p.status.links?.map((l) => <p key={l.href}><a href={l.href} target="_blank" rel="noreferrer">{l.text}</a></p>)}
          </div>
        )}
      </div>

      {p.offers.length > 0 && (
        <section className="block" aria-labelledby="more-title">
          <h2 id="more-title" className="h">keep it moving</h2>
          {p.offers.map((o, i) => <OfferRow key={i} o={o} now={s?.now ?? 0n} price={price} disabled={p.busy || p.wallet !== "ready"} onClick={() => p.onOffer(o)} />)}
          {p.wallet !== "ready" && <p className="small muted">connect a wallet on {p.chainName.toLowerCase()} to use these.</p>}
        </section>
      )}

      <section className="block" aria-labelledby="ver-title">
        <div className="row-between">
          <h2 id="ver-title" className="h">{p.nav.title}</h2>
          <div className="arrows">
            <button className="btn sq" aria-label="older version" disabled={!p.nav.canPrev} onClick={p.nav.onPrev}>‹</button>
            <button className="btn sq" aria-label="newer version" disabled={!p.nav.canNext} onClick={p.nav.onNext}>›</button>
          </div>
        </div>
        {p.nav.note && <p className="small muted">{p.nav.note}</p>}
        {p.nav.round ? <WishList round={p.nav.round} /> : <p className="muted">no version has been built yet. the first batch makes version 1.</p>}
      </section>

      {open && open.wishes.length > 0 && (
        <section className="block" aria-labelledby="open-title">
          <h2 id="open-title" className="h">waiting in batch {open.id.toString()}</h2>
          <WishList round={open} />
        </section>
      )}
    </div>
  );
}

function OfferRow({ o, now, price, disabled, onClick }: { o: Offer; now: bigint; price: bigint | null; disabled: boolean; onClick: () => void }) {
  const t: Record<Offer["kind"], [string, string]> = {
    dispatch: ["send the batch", o.kind === "dispatch" ? `${o.reason}. no charge to you.` : ""],
    fundShortfall: ["pay the gap", o.kind === "fundShortfall" ? `batch ${o.roundId} is sealed but ${fmt(o.shortfall)} imd short. pay it and the batch goes now (no nft for this). otherwise anyone can retire it ${when(o.retireAt, now)}.` : ""],
    retire: ["retire the batch", o.kind === "retire" ? `batch ${o.roundId} stayed short past its last wish's refund time. retiring it lets the next batch go; its credit stays refundable.` : ""],
    prove: ["prove and send", o.kind === "prove" ? `version ${o.v} succeeded but its job id is not on chain yet. the page fetches the result document, checks its hash, then you send the proof and a dispatch.` : ""],
    skip: ["skip, then send", o.kind === "skip" ? `${o.reason}. skipping costs nothing; a second transaction sends the next batch.` : ""],
    retry: [`retry · ${price ? fmt(price) : "?"} imd`, o.kind === "retry" ? `${o.reason}. you pay the whole live price; no nft.` : ""],
    refund: [`refund ${o.kind === "refund" ? fmt(o.amount) : ""} imd`, o.kind === "refund" ? `change #${o.tokenId} has unspent credit. refunding before its build cancels the wish.` : ""],
  };
  const [label, text] = t[o.kind];
  return (
    <div className="offer">
      <p className="small">{text}</p>
      <button className="btn" disabled={disabled} onClick={onClick}>{label}</button>
    </div>
  );
}

function WishList({ round }: { round: RoundView }) {
  if (!round.wishes.length) return <p className="muted">no wishes yet.</p>;
  return (
    <ol className="wishes">
      {round.wishes.map((w) => (
        <li key={w.tokenId.toString()} className={w.cancelled ? "cancelled" : undefined}>
          <span className="num tag">#{w.tokenId.toString()}</span>
          <span className="wish">{w.wish}</span>
          {w.cancelled && <span className="small label">cancelled</span>}
        </li>
      ))}
      {round.state === RoundState.Skipped && <li className="small muted">this batch was skipped.</li>}
    </ol>
  );
}

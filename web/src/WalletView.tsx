import { canRefund, fmt, fmtExact, wishState, type Snapshot, type Wish } from "./logic";

/**
 * The change nft has no picture: its metadata is a name, the wish as description and a background colour.
 * So the card is drawn here, in the site's look, from what the contract already told the page.
 */
export function ChangeCard({ w, version }: { w: Wish; version?: bigint }) {
  const where = version !== undefined ? `version ${version}` : `batch ${w.roundId}`;
  return (
    <div className="nft" role="group" aria-label={`change #${w.tokenId} (${where})`}>
      <span className="nft-name" aria-hidden="true">changeme</span>
      <span className="nft-id num" aria-hidden="true">change #{w.tokenId.toString()}</span>
      {/* the whole wish is on the card: a long one scrolls inside the square (focus it and use the arrow keys) */}
      <p className="nft-wish" tabIndex={0} role="group" aria-label="wish">{w.wish}</p>
      <span className="nft-where num" aria-hidden="true">{where}</span>
    </div>
  );
}

export type WalletViewProps = {
  title: string;
  snap: Snapshot | null;
  account: string;
  txs: Record<string, string>;
  explorer: string;
  busy: boolean;
  onRefund: (w: Wish) => void;
  onShowVersion: (v: bigint) => void;
  head: (extra: React.ReactNode) => React.ReactNode;
  onDisconnect: () => void;
};

export function WalletView(p: WalletViewProps) {
  const me = p.account.toLowerCase();
  const mine = (p.snap?.rounds ?? []).flatMap((r) => r.wishes.filter((w) => w.contributor.toLowerCase() === me))
    .sort((a, b) => (a.tokenId < b.tokenId ? 1 : -1));
  const now = p.snap?.now ?? 0n;
  return (
    <section className="view wallet" aria-labelledby="wallet-title">
      {p.head(<button type="button" className="btn" onClick={p.onDisconnect}>disconnect</button>)}
      <div className="scroll">
        <h2 id="wallet-title" className="h pad">your wishes</h2>
        {!p.snap ? <p className="pad muted">reading the contract…</p>
          : mine.length === 0 ? <p className="pad">you have not made a wish yet.</p>
          : (
            <ul className="mine-list">
              {mine.map((w) => {
                const r = p.snap!.rounds.find((x) => x.id === w.roundId);
                const st = wishState(w, r);
                const tx = p.txs[w.tokenId.toString()];
                return (
                  <li key={w.tokenId.toString()} className="mine-row">
                    <ChangeCard w={w} version={st.version} />
                    <div className="mine-body">
                      <p className="row-between"><strong className="num">change #{w.tokenId.toString()}</strong><span className="num small">{fmt(w.paid)} imd</span></p>
                      <p className="bubble-text">{w.wish}</p>
                      <p className="small">
                        {st.version !== undefined ? <button type="button" className="linkish" onClick={() => p.onShowVersion(st.version!)}>{st.text}</button> : st.text}
                      </p>
                      {tx && <p className="small links-row"><a href={`${p.explorer}/tx/${tx}`} target="_blank" rel="noreferrer">transaction</a></p>}
                      {canRefund(w, now) && <button type="button" className="btn" disabled={p.busy} onClick={() => p.onRefund(w)}>refund {fmtExact(w.remaining)} imd</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </section>
  );
}

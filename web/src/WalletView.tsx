import { canRefund, fmt, tokenArt, wishState, type Snapshot, type Wish } from "./logic";
import { OPENSEA_ASSET } from "./config";

export type WalletViewProps = {
  title: string;
  snap: Snapshot | null;
  account: string;
  txs: Record<string, string>;
  uris: Record<string, string | null>;
  explorer: string;
  contract: string;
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
                const art = tokenArt(p.uris[w.tokenId.toString()]);
                const tx = p.txs[w.tokenId.toString()];
                return (
                  <li key={w.tokenId.toString()} className="mine-row">
                    {art.image
                      ? <img className="nft" src={art.image} alt={`change #${w.tokenId}`} width={64} height={64} />
                      : <span className="nft" style={art.color ? { background: art.color } : undefined} role="img" aria-label={`change #${w.tokenId}`}><span className="num">#{w.tokenId.toString()}</span></span>}
                    <div className="mine-body">
                      <p className="row-between"><strong className="num">change #{w.tokenId.toString()}</strong><span className="num small">{fmt(w.paid)} imd</span></p>
                      <p className="bubble-text">{w.wish}</p>
                      <p className="small">
                        {st.version !== undefined ? <button type="button" className="linkish" onClick={() => p.onShowVersion(st.version!)}>{st.text}</button> : st.text}
                      </p>
                      <p className="small links-row">
                        {tx && <a href={`${p.explorer}/tx/${tx}`} target="_blank" rel="noreferrer">transaction</a>}
                        <a href={`${OPENSEA_ASSET}${p.contract}/${w.tokenId}`} target="_blank" rel="noreferrer">opensea</a>
                      </p>
                      {canRefund(w, now) && <button type="button" className="btn" disabled={p.busy} onClick={() => p.onRefund(w)}>refund {fmt(w.remaining)} imd</button>}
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

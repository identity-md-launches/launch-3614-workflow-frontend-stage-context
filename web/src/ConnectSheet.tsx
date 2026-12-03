import { useEffect, useRef } from "react";
import { useAccount, useConnect, type Connector } from "wagmi";
import { WALLET_ICONS } from "./wallet-icons";
import { OPEN_IN, isMobileBrowser } from "./open-in";

const svg = (s: string) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;

/** The one connect sheet: EIP-6963 wallets by name, "open in" links on phones, then Coinbase Smart Wallet. */
export function ConnectSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mobile = isMobileBrowser();
  const { isConnected } = useAccount();
  const { connectors, connect, isPending, variables, error, reset } = useConnect();
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    reset();
    sheet.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, reset, onClose]);
  useEffect(() => { if (isConnected && open) onClose(); }, [isConnected, open, onClose]);
  if (!open) return null;

  const named = connectors.some((c) => c.type === "injected" && c.id !== "injected");
  const listed = [...connectors.filter((c) => c.type === "injected"), ...connectors.filter((c) => c.type !== "injected")]
    .filter((c) => !(c.id === "injected" && named));
  const label = (c: Connector) => (c.id === "injected" ? "browser wallet" : c.id === "coinbaseWalletSDK" && mobile ? "coinbase smart wallet" : c.name.toLowerCase());
  const icon = (c: Connector) => c.icon ?? (WALLET_ICONS[c.id] ? svg(WALLET_ICONS[c.id]) : undefined);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-labelledby="connect-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2 id="connect-title">connect a wallet</h2><button className="x" aria-label="close" onClick={onClose}>×</button></div>
        {mobile && OPEN_IN.map((w) => (
          <a key={w.id} className="row" href={w.href(location.href)}>
            <span className="ic"><img width={28} height={28} src={svg(WALLET_ICONS[w.id] ?? "")} alt="" /></span>
            <span>open in {w.name.toLowerCase()}</span>
          </a>
        ))}
        {listed.filter((c) => !mobile || c.type !== "injected").map((c) => (
          <button key={c.uid} className="row" onClick={() => connect({ connector: c })} disabled={isPending}>
            <span className="ic">{icon(c) ? <img width={28} height={28} src={icon(c)} alt="" /> : null}</span>
            <span>{label(c)}{isPending && variables?.connector === c ? " · opening…" : ""}</span>
          </button>
        ))}
        {error && <p className="sheet-note err" role="status">{/reject|denied/i.test(error.message) ? "you closed the wallet prompt. pick a wallet to try again." : (error as any).shortMessage ?? error.message}</p>}
      </div>
    </div>
  );
}

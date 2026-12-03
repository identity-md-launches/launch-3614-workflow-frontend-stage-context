import { useEffect, useRef, useState } from "react";
import { useAccount, useConnect, useDisconnect, type Connector } from "wagmi";
import { WALLET_ICONS } from "./wallet-icons";
import { OPEN_IN, isMobileBrowser } from "./open-in";
import { shortAddr } from "./logic";

const svg = (s: string) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;

/** The one connect control and its sheet: the network's structure in the site's own type and colors. */
export function ConnectSheet({ open, setOpen, wrongChain, chainName, onSwitch, switching }: {
  open: boolean; setOpen: (o: boolean) => void; wrongChain: boolean; chainName: string; onSwitch: () => void; switching: boolean;
}) {
  const mobile = isMobileBrowser();
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending, variables, error, reset } = useConnect();
  const { disconnect } = useDisconnect();
  const [menu, setMenu] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open && !menu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setMenu(false); opener.current?.focus(); } };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, menu, setOpen]);
  useEffect(() => { if (open) { reset(); sheet.current?.querySelector<HTMLElement>("button, a")?.focus(); } }, [open, reset]);
  useEffect(() => { if (isConnected) setOpen(false); }, [isConnected, setOpen]);

  const named = connectors.some((c) => c.type === "injected" && c.id !== "injected");
  const listed = [...connectors.filter((c) => c.type === "injected"), ...connectors.filter((c) => c.type !== "injected")]
    .filter((c) => !(c.id === "injected" && named));
  const label = (c: Connector) => (c.id === "injected" ? "browser wallet" : c.id === "coinbaseWalletSDK" && mobile ? "coinbase smart wallet" : c.name.toLowerCase());
  const icon = (c: Connector) => c.icon ?? (WALLET_ICONS[c.id] ? svg(WALLET_ICONS[c.id]) : undefined);
  const close = () => { setOpen(false); opener.current?.focus(); };

  if (isConnected && address) {
    if (wrongChain) return <button className="btn btn-accent" onClick={onSwitch} disabled={switching}>{switching ? "switching…" : `switch to ${chainName.toLowerCase()}`}</button>;
    return (
      <div className="menu-wrap">
        <button ref={opener} className="btn" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
          <span className="addr">{shortAddr(address)}</span>
        </button>
        {menu && (
          <div className="menu" role="menu">
            <button role="menuitem" className="row" onClick={() => { setMenu(false); disconnect(); }}>disconnect</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      <button ref={opener} className="btn btn-accent" onClick={() => setOpen(true)}>connect</button>
      {open && (
        <div className="sheet-bg" onClick={close}>
          <div ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-labelledby="connect-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head"><h2 id="connect-title">connect a wallet</h2><button className="x" aria-label="close" onClick={close}>×</button></div>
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
            {error && <p className="note err" role="status">{/reject|denied/i.test(error.message) ? "you closed the wallet prompt. pick a wallet to try again." : (error as any).shortMessage ?? error.message}</p>}
          </div>
        </div>
      )}
    </>
  );
}

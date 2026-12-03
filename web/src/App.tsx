import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount, useConfig, usePublicClient } from "wagmi";
import { getWalletClient } from "wagmi/actions";
import { parseEventLogs, type Address, type PublicClient } from "viem";
import { erc20Abi, IPFS_GATEWAY, type Deployment } from "./config";
import { readSnapshot, readEnsCid, jobCid, projectHead, readResultUri, fetchResultDocument } from "./chain";
import { offers as computeOffers, type Offer, type Snapshot } from "./logic";
import { describeLogs, errorText } from "./receipts";
import { ConnectSheet } from "./ConnectSheet";
import { Panel, type Status, type WalletState } from "./Panel";

type Call = { functionName: string; args: unknown[]; approve?: bigint };

export function App({ d }: { d: Deployment }) {
  const client = usePublicClient({ chainId: d.chain.id }) as PublicClient;
  const { address, chainId, isConnected, connector } = useAccount();
  const config = useConfig();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ensCid, setEnsCid] = useState<string | null | undefined>(undefined);
  const [shown, setShown] = useState<number | null>(null); // index into versions; null = the live ENS site
  const [cids, setCids] = useState<Record<string, string | null>>({});
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [switching, setSwitching] = useState(false);
  const wrongChain = isConnected && chainId !== d.chain.id;
  const walletState: WalletState = !isConnected ? "disconnected" : wrongChain ? "wrong-chain" : "ready";
  const explorer = d.network.explorer.replace(/\/$/, "");

  const refresh = useCallback(async () => {
    try { setSnap(await readSnapshot(client, d)); setLoadError(null); }
    catch (e) { setLoadError(`could not read the contract: ${errorText(e)}`); }
    if (address) client.readContract({ address: d.imd.address, abi: erc20Abi, functionName: "balanceOf", args: [address] }).then(setBalance, () => setBalance(null));
  }, [client, d, address]);

  useEffect(() => { refresh(); const t = setInterval(refresh, 30000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { readEnsCid(client).then(setEnsCid, () => setEnsCid(null)); }, [client]);

  const versions = snap?.versions ?? [];
  const sel = shown === null ? null : versions[shown] ?? null;
  useEffect(() => {
    if (!sel?.jobId || sel.jobId in cids) return;
    jobCid(sel.jobId).then((c) => setCids((m) => ({ ...m, [sel.jobId]: c })), () => setCids((m) => ({ ...m, [sel.jobId]: null })));
  }, [sel, cids]);
  const frameCid = sel ? (sel.jobId ? cids[sel.jobId] ?? null : null) : ensCid ?? null;
  const latest = versions[versions.length - 1];
  const navRound = snap?.rounds.find((r) => r.id === (sel ?? latest)?.roundId) ?? null;
  const nav = {
    title: sel ? `version ${sel.v} of ${versions.length}` : versions.length ? `live site · ${versions.length} ${versions.length === 1 ? "version" : "versions"}` : "live site",
    canPrev: versions.length > 0 && shown !== 0,
    canNext: shown !== null,
    onPrev: () => setShown((i) => (i === null ? versions.length - 1 : Math.max(0, i - 1))),
    onNext: () => setShown((i) => (i === null || i >= versions.length - 1 ? null : i + 1)),
    round: navRound,
    note: sel && !sel.jobId ? "this version's job id is not proven yet, so its site cannot be shown." : sel && sel.jobId && cids[sel.jobId] === null ? "the job api has no site for this version." : undefined,
  };
  const offers = useMemo(() => (snap ? computeOffers(snap, address) : []), [snap, address]);

  async function switchChain() {
    if (!connector) return;
    setSwitching(true);
    const provider = (await connector.getProvider()) as { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
    const params = [{ chainId: d.walletAddChain.chainId }];
    try {
      await provider.request({ method: "wallet_switchEthereumChain", params });
    } catch (e: any) {
      const unknown = e?.code === 4902 || e?.data?.originalError?.code === 4902 || /unrecognized|unknown chain|not added|4902/i.test(e?.message ?? "");
      if (!unknown) { setStatus({ kind: "err", lines: [errorText(e)] }); setSwitching(false); return; }
      try {
        await provider.request({ method: "wallet_addEthereumChain", params: [d.walletAddChain] });
        await provider.request({ method: "wallet_switchEthereumChain", params });
      } catch (e2) { setStatus({ kind: "err", lines: [errorText(e2)] }); }
    }
    setSwitching(false);
  }

  /** Approve exactly what the call pulls (only when short), simulate, sign, then report from the receipt. */
  async function send(calls: Call[], intro: string) {
    if (!address || !isConnected) { setSheetOpen(true); return; }
    if (wrongChain) { setStatus({ kind: "err", lines: [`switch your wallet to ${d.network.name.toLowerCase()} first.`] }); return; }
    setBusy(true);
    const lines: string[] = [];
    const links: { href: string; text: string }[] = [];
    try {
      const wallet = await getWalletClient(config, { chainId: d.chain.id, account: address });
      for (const call of calls) {
        if (call.approve) {
          const allowance = await client.readContract({ address: d.imd.address, abi: erc20Abi, functionName: "allowance", args: [address, d.changeme.address] });
          if (allowance < call.approve) {
            setStatus({ kind: "info", lines: [...lines, `step 1: approve exactly the imd this needs. confirm in your wallet.`] });
            const { request } = await client.simulateContract({ account: address, address: d.imd.address, abi: erc20Abi, functionName: "approve", args: [d.changeme.address, call.approve] });
            const h = await wallet.writeContract(request);
            setStatus({ kind: "info", lines: [...lines, "approval sent. waiting for it to confirm…"], links: [{ href: `${explorer}/tx/${h}`, text: "view the approval" }] });
            const r = await client.waitForTransactionReceipt({ hash: h });
            const after = await client.readContract({ address: d.imd.address, abi: erc20Abi, functionName: "allowance", args: [address, d.changeme.address] });
            if (r.status !== "success" || after < call.approve) throw new Error("the approval did not take effect, so nothing else was sent.");
          }
        }
        setStatus({ kind: "info", lines: [...lines, `${intro} checking it with the contract first…`] });
        const { request } = await client.simulateContract({ account: address, address: d.changeme.address, abi: d.changeme.abi, functionName: call.functionName, args: call.args } as any);
        setStatus({ kind: "info", lines: [...lines, "confirm in your wallet."] });
        const hash = await wallet.writeContract(request as any);
        setStatus({ kind: "info", lines: [...lines, "sent. waiting for the block…"], links: [{ href: `${explorer}/tx/${hash}`, text: "view the transaction" }] });
        const receipt = await client.waitForTransactionReceipt({ hash });
        links.push({ href: `${explorer}/tx/${hash}`, text: "view the transaction" });
        if (receipt.status !== "success") throw new Error("the transaction reverted on chain; nothing changed.");
        const parsed = parseEventLogs({ abi: d.changeme.abi, logs: receipt.logs.filter((l) => l.address.toLowerCase() === d.changeme.address.toLowerCase()) }) as any[];
        const out = describeLogs(parsed);
        lines.push(...out.lines);
        for (const id of out.tokenIds) links.push({ href: `${explorer}/nft/${d.changeme.address}/${id}`, text: `see change #${id}` });
      }
      setStatus({ kind: "ok", lines, links });
    } catch (e) {
      setStatus({ kind: "err", lines: [...lines, errorText(e)], links });
    } finally {
      setBusy(false);
      refresh();
    }
  }

  async function contribute(wish: string, amount: bigint) {
    if (!snap?.price) return;
    const fresh = await readSnapshot(client, d).catch(() => snap);
    setSnap(fresh);
    const open = fresh.rounds.find((r) => r.id === fresh.openRound);
    if (!open || !fresh.price) return setStatus({ kind: "err", lines: ["the build price is unavailable right now."] });
    send([{ functionName: "contributeTo", args: [wish, amount, fresh.price, fresh.openRound, BigInt(open.wishCount), []], approve: amount }], "sending your wish.");
  }

  async function offer(o: Offer) {
    const price = snap?.price ?? 0n;
    switch (o.kind) {
      case "dispatch": case "retire": return send([{ functionName: "dispatch", args: [] }], "sending the waiting batch.");
      case "fundShortfall": return send([{ functionName: "fundShortfall", args: [o.roundId, o.shortfall], approve: o.shortfall }], `paying ${o.shortfall} wei of imd to complete the batch.`);
      case "skip": return send([{ functionName: "skip", args: [] }, { functionName: "dispatch", args: [] }], "skipping the stuck build.");
      case "refund": return send([{ functionName: "refund", args: [o.tokenId] }], "refunding your credit.");
      case "retry": {
        let parent = "";
        if (o.needsParent) {
          const last = snap?.versions.filter((v) => v.jobId).pop();
          parent = last ? (await projectHead(last.jobId).catch(() => null)) ?? "" : "";
          if (!parent) return setStatus({ kind: "err", lines: ["the job api did not give the project's newest job, so a retry cannot name its parent."] });
        }
        return send([{ functionName: "retry", args: [parent, price], approve: price }], "paying for a new build.");
      }
      case "prove": {
        setBusy(true);
        setStatus({ kind: "info", lines: ["fetching the result document…"] });
        try {
          const uri = await readResultUri(client, d, o.v);
          if (!uri || !uri.uri) throw new Error("no result uri was recorded for this version.");
          if (!uri.complete) throw new Error("the recorded uri is cut short; read the full one from the intake's completed event.");
          const doc = await fetchResultDocument(uri.uri, o.resultHash);
          if (!doc.ok) throw new Error(`the document hashes to ${doc.hash}, not the committed ${o.resultHash}. nothing was sent.`);
          setBusy(false);
          return send([{ functionName: "proveJobOnly", args: [o.attemptId, doc.bytes] }, { functionName: "dispatch", args: [] }], "the document matches its hash. sending the proof.");
        } catch (e) { setStatus({ kind: "err", lines: [errorText(e)] }); setBusy(false); }
      }
    }
  }

  return (
    <>
      <header className="bar">
        <a className="brand" href="./" aria-label="changeme home">changeme</a>
        <div className="bar-right">
          <button className="btn" aria-expanded={panelOpen} aria-controls="panel" onClick={() => setPanelOpen(!panelOpen)}>{panelOpen ? "hide wishes" : "wishes"}</button>
          <ConnectSheet open={sheetOpen} setOpen={setSheetOpen} wrongChain={wrongChain} chainName={d.network.name} onSwitch={switchChain} switching={switching} />
        </div>
      </header>
      <main className="stage">
        {frameCid ? (
          <iframe key={frameCid} className="frame" title={sel ? `version ${sel.v} of the site` : "the site the swarm last built"} src={`${IPFS_GATEWAY}${frameCid}/`}
            sandbox="allow-scripts" referrerPolicy="no-referrer" loading="eager" />
        ) : (
          <div className="canvas">
            <h1 className="display">this site is ____</h1>
            <p>{ensCid === undefined && !sel ? "looking up the current version…" : sel ? "this version has no site to show yet." : "nobody has changed it yet."}</p>
          </div>
        )}
      </main>
      <aside id="panel" className="panel" hidden={!panelOpen} aria-label="wishes">
        <Panel snap={snap} loadError={loadError} nav={nav} wallet={walletState} chainName={d.network.name} balance={balance} busy={busy}
          status={status} offers={offers} onContribute={contribute} onOffer={offer} onConnect={() => setSheetOpen(true)} />
        <p className="small muted foot">
          <a href={`${explorer}/address/${d.changeme.address}`} target="_blank" rel="noreferrer">changeme contract</a> · {d.network.name.toLowerCase()} · wishes are shown as plain text
        </p>
      </aside>
    </>
  );
}

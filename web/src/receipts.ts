/** What a confirmed transaction did, from its own events. Never from the simulation. */
import { decodeErrorResult } from "viem";
import { fmt } from "./logic";
import { GET_IMD, IMD_ERRORS, MISSING_APPROVAL, REFUSED, ShortBalance, imdErrorAbi, shortBalanceText } from "./imd";

export type ParsedLog = { eventName: string; args: Record<string, any> };
export type Outcome = { lines: string[]; tokenIds: bigint[] };

export function describeLogs(logs: ParsedLog[]): Outcome {
  const lines: string[] = [];
  const tokenIds: bigint[] = [];
  for (const l of logs) {
    const a = l.args;
    switch (l.eventName) {
      case "ReceiptMinted": tokenIds.push(a.tokenId); lines.push(`change #${a.tokenId} minted for your wish (${fmt(a.paid)} imd, batch ${a.round}).`); break;
      case "RoundSent": lines.push(`batch ${a.round} went to the swarm as build ${a.attemptId} for ${fmt(a.price)} imd.`); break;
      case "ShortfallFunded": lines.push(`you paid ${fmt(a.amount)} imd to complete batch ${a.round}.`); break;
      case "RoundSkipped": lines.push(a.attemptId === 0n ? `batch ${a.round} was retired; its credit stays refundable.` : `batch ${a.round} was skipped.`); break;
      case "JobProven": lines.push(`version ${a.version} is proven: job ${a.jobId}.`); break;
      case "ContributionRefunded": lines.push(`${fmt(a.amount)} imd went back to you for change #${a.tokenId}${a.cancelled ? "; that wish is now cancelled" : ""}.`); break;
      case "WishOmitted": lines.push(`change #${a.tokenId} was left out of batch ${a.round}.`); break;
      case "RoundBuilt": lines.push(`batch ${a.round} was built as version ${a.version}.`); break;
      case "AttemptFailed": lines.push(`build ${a.attemptId} failed (status ${a.status}).`); break;
    }
  }
  if (!lines.length) lines.push("the transaction confirmed, but the contract recorded no change.");
  return { lines, tokenIds };
}

/** What a failed call says to the visitor: one plain line, an optional link, and the raw code behind "details". */
export type Explained = { text: string; link?: { href: string; text: string }; details?: string };

const HINTS: Record<string, string> = {
  BatchChanged: "the batch changed while you were deciding. check the new numbers and send again.",
  PriceAboveMax: "the live price rose above what you approved. check it and send again.",
  PriceUnavailable: "the build price is unavailable right now, so nothing can be sent.",
  AmountBelowMinimum: "send at least 0.1 imd.",
  InvalidWishByte: "your wish has a character the contract refuses.",
  RefundNotReady: "this credit can be refunded a day after it was sent.",
  NotRecoverableYet: "a build can be retried or skipped a full day after it was sent.",
  ShortfallUnavailable: "this batch no longer needs a shortfall payment.",
  ResultHashMismatch: "the result document does not match the hash the contract was given, so nothing was sent.",
  BadResultDocument: "the contract cannot read a job id from the result document, so nothing was sent.",
  AlreadyProven: "this version's proof is already recorded.",
};

/** Every error in the cause chain, outermost first. */
function chain(e: any): any[] {
  const out: any[] = [];
  for (let x = e, i = 0; x && typeof x === "object" && i < 12; x = x.cause, i++) out.push(x);
  return out;
}
const HEX = /^0x[0-9a-fA-F]{8,}$/;
/** The revert data (or at least its 4-byte selector) wherever a wallet or viem put it. */
export function revertData(e: any): `0x${string}` | null {
  for (const x of chain(e)) {
    for (const v of [x.raw, x.data, x.data?.data, x.signature, x.error?.data, x.error?.data?.data])
      if (typeof v === "string" && HEX.test(v)) return v.toLowerCase() as `0x${string}`;
  }
  for (const x of chain(e)) {
    const m = String(x.message ?? x.shortMessage ?? "").match(/(?:signature|data)[^0x]*(0x[0-9a-fA-F]{8,})/);
    if (m) return m[1].toLowerCase() as `0x${string}`;
  }
  return null;
}
const errorNameOf = (e: any): string | null => {
  for (const x of chain(e)) { const n = x.data?.errorName ?? x.errorName; if (typeof n === "string") return n; }
  return null;
};
const isRevert = (e: any) => chain(e).some((x) => /Revert/.test(x.name ?? "") || /revert/i.test(x.shortMessage ?? x.message ?? ""));

/**
 * A short, human reason for a failed call or a closed wallet prompt. The IMD token's own refusals are
 * translated (insufficient balance, insufficient allowance); any refusal the site cannot name says so
 * plainly and keeps the raw code for "details".
 */
export function explain(e: any, chainName = "ethereum"): Explained {
  if (e instanceof ShortBalance || e?.name === "ShortBalance")
    return { text: shortBalanceText(e.balance, e.needed, chainName), link: { href: GET_IMD, text: "get imd" } };
  const msg: string = e?.shortMessage ?? e?.message ?? String(e);
  if (chain(e).some((x) => x.code === 4001) || /user (rejected|denied)|rejected the request|denied transaction/i.test(msg)) return { text: "you declined in your wallet. nothing was sent." };
  const raw = revertData(e);
  const sel = raw?.slice(0, 10);
  const name = errorNameOf(e) ?? (sel ? (IMD_ERRORS as Record<string, string>)[sel] ?? null : null);
  if (name === "ERC20InsufficientBalance") {
    let balance: bigint | undefined, needed: bigint | undefined;
    const args = chain(e).map((x) => x.data?.args).find((a) => Array.isArray(a) && a.length === 3);
    if (args) { balance = args[1]; needed = args[2]; }
    else if (raw && raw.length >= 10 + 64 * 3) {
      try { const d = decodeErrorResult({ abi: imdErrorAbi, data: raw }); balance = (d.args as any)[1]; needed = (d.args as any)[2]; } catch { /* keep the generic line */ }
    }
    if (balance !== undefined && needed !== undefined) return { text: shortBalanceText(balance, needed, chainName), link: { href: GET_IMD, text: "get imd" } };
    return { text: `this wallet does not hold enough imd on ${chainName.toLowerCase()}.`, link: { href: GET_IMD, text: "get imd" } };
  }
  if (name === "ERC20InsufficientAllowance") return { text: MISSING_APPROVAL };
  if (name && HINTS[name]) return { text: HINTS[name] };
  if (name || raw || isRevert(e)) return { text: REFUSED, details: [name, raw].filter(Boolean).join(" · ") || msg.split("\n")[0] };
  return { text: msg.split("\n")[0].toLowerCase() };
}

export const errorText = (e: any, chainName?: string): string => explain(e, chainName).text;

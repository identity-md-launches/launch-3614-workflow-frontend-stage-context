/** What a confirmed transaction did, from its own events. Never from the simulation. */
import { fmt } from "./logic";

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

/** A short, human reason for a failed call or a closed wallet prompt. */
export function errorText(e: any): string {
  const msg: string = e?.shortMessage ?? e?.message ?? String(e);
  if (/user (rejected|denied)|rejected the request|denied transaction/i.test(msg) || e?.code === 4001) return "you declined in your wallet. nothing was sent.";
  const name = e?.cause?.data?.errorName ?? e?.data?.errorName;
  const hints: Record<string, string> = {
    BatchChanged: "the batch changed while you were deciding. check the new numbers and send again.",
    PriceAboveMax: "the live price rose above what you approved. check it and send again.",
    PriceUnavailable: "the build price is unavailable right now, so nothing can be sent.",
    AmountBelowMinimum: "send at least 0.1 imd.",
    InvalidWishByte: "your wish has a character the contract refuses.",
    RefundNotReady: "this credit can be refunded a day after it was sent.",
    NotRecoverableYet: "a build can be retried or skipped a full day after it was sent.",
    ShortfallUnavailable: "this batch no longer needs a shortfall payment.",
    ResultHashMismatch: "the result document does not match its committed hash.",
  };
  if (name) return hints[name] ?? `the contract refused: ${name}.`;
  return msg.split("\n")[0].toLowerCase();
}

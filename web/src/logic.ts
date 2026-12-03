/** Pure rules the page applies. Every one mirrors the contract or the README's Final public ABI. */
import { formatUnits } from "viem";

export const MIN_ENTRY = 10n ** 17n; // 0.1 IMD, MIN_ENTRY in the contract
export const MAX_WISH = 140;
export const MAX_ROUND_WISHES = 50;
const ALLOWED = /^[a-z0-9 .,!?'\-:;()"]*$/;

export type WishCheck = { ok: boolean; message: string };
/** The contract's admission rule: 1 to 140 bytes of a-z 0-9 space . , ! ? ' - : ; ( ) " with a letter or digit. */
export function checkWish(w: string): WishCheck {
  if (w.length === 0) return { ok: false, message: "" };
  if (w.length > MAX_WISH) return { ok: false, message: `${w.length - MAX_WISH} characters too long` };
  if (!ALLOWED.test(w)) {
    const bad = [...w].find((ch) => !ALLOWED.test(ch));
    return { ok: false, message: /[A-Z]/.test(bad ?? "") ? "use lowercase letters" : `“${bad}” is not allowed; use a-z, 0-9 and . , ! ? ' - : ; ( ) "` };
  }
  if (!/[a-z0-9]/.test(w)) return { ok: false, message: "add at least one letter or number" };
  return { ok: true, message: "" };
}

export enum HeadMode { Open = 0, Continue = 1, NeedsProof = 2, Unknown = 3 }
export enum RoundState { Open = 0, Sent = 1, Built = 2, Skipped = 3 }
export enum AttemptStatus { None = 0, Pending = 1, Succeeded = 2, Refused = 3, Failed = 4, Abandoned = 5 }

/** The quote admission reads: open for an Open head, continue for Continue/NeedsProof, both (higher) for Unknown before any version. */
export function livePrice(mode: HeadMode, versionCount: bigint, open: bigint | null, cont: bigint | null): bigint | null {
  const pick = (x: bigint | null) => (x && x > 0n ? x : null);
  if (mode === HeadMode.Open) return pick(open);
  if (mode === HeadMode.Unknown && versionCount === 0n) {
    const a = pick(open), b = pick(cont);
    return a && b ? (a > b ? a : b) : null;
  }
  return pick(cont);
}

/** Amount formatting in IMD units with at most 4 decimals, never rounding a nonzero value to 0. */
export function fmt(v: bigint, decimals = 18): string {
  const s = formatUnits(v, decimals);
  const [i, f = ""] = s.split(".");
  const cut = f.slice(0, 4).replace(/0+$/, "");
  if (!cut && v > 0n && i === "0") return "<0.0001";
  return cut ? `${i}.${cut}` : i;
}

/** How many more minimum wishes the open batch needs. */
export function wishesToGo(gap: bigint): bigint {
  if (gap <= 0n) return 0n;
  return (gap + MIN_ENTRY - 1n) / MIN_ENTRY;
}

const B32 = "abcdefghijklmnopqrstuvwxyz234567";
function base32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = "1" + out; else break; }
  return out;
}
function hexToBytes(hex: string): Uint8Array {
  const h = hex.replace(/^0x/, "");
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}
/** ENSIP-7 contenthash to an IPFS CID string; null when absent or not IPFS. */
export function decodeContenthash(hex: string | null | undefined): string | null {
  if (!hex || hex === "0x") return null;
  const b = hexToBytes(hex);
  if (b.length < 4 || b[0] !== 0xe3 || b[1] !== 0x01) return null; // ipfs-ns, varint 0xe3 0x01
  const cid = b.slice(2);
  if (cid[0] === 0x12 && cid[1] === 0x20) return base58(cid); // CIDv0 multihash
  if (cid[0] === 0x01) return "b" + base32(cid);
  return null;
}
/** A CID safe to place in the gateway URL path. */
export function safeCid(cid: unknown): string | null {
  return typeof cid === "string" && /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/.test(cid) ? cid : null;
}
/** The site CID of a job from GET /jobs/:id (site.cid, else a publication record). */
export function jobSiteCid(job: any): string | null {
  return safeCid(job?.site?.cid) ?? safeCid(job?.publication?.cid) ?? safeCid(job?.result?.site?.cid) ?? null;
}
/** The project's newest job from GET /jobs/:id (project.head). */
export function jobProjectHead(job: any): string | null {
  const h = job?.project?.head;
  const id = typeof h === "string" ? h : typeof h?.id === "string" ? h.id : typeof h?.jobId === "string" ? h.jobId : null;
  return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : null;
}

export type Wish = { tokenId: bigint; wish: string; cancelled: boolean; remaining: bigint; refundableAt: bigint; contributor: string; paid: bigint; roundId: bigint };
export type RoundView = {
  id: bigint; state: RoundState; wishCount: number; attemptCount: number; lastAttempt: bigint; version: bigint;
  contributed: bigint; available: bigint; wishes: Wish[];
};
export type AttemptView = { id: bigint; round: bigint; status: AttemptStatus; sentAt: bigint; settledAt: bigint; resultHash: string; jobId: string; parentJobId: string };
export type VersionView = { v: bigint; roundId: bigint; attemptId: bigint; resultHash: string; jobId: string };

export type Snapshot = {
  now: bigint;
  openRound: bigint; nextRound: bigint; versionCount: bigint;
  activeAttempt: bigint; recoveringRound: bigint; newestCandidate: bigint; headAttempt: bigint;
  head: { mode: HeadMode; parentJobId: string };
  prices: { open: bigint | null; cont: bigint | null };
  price: bigint | null;
  rounds: RoundView[];
  versions: VersionView[];
  attempts: Record<string, AttemptView>;
};

export type Offer =
  | { kind: "dispatch"; reason: string }
  | { kind: "fundShortfall"; roundId: bigint; shortfall: bigint; retireAt: bigint }
  | { kind: "retire"; roundId: bigint; retireAt: bigint }
  | { kind: "prove"; attemptId: bigint; v: bigint; resultHash: string }
  | { kind: "skip"; reason: string }
  | { kind: "retry"; needsParent: boolean; reason: string }
  | { kind: "refund"; tokenId: bigint; amount: bigint };

const ready = (sentAt: bigint, now: bigint) => sentAt > 0n && now >= sentAt + 86400n;

/** Which secondary calls the contract allows right now, from a snapshot (simulation is the final check). */
export function offers(s: Snapshot, account?: string): Offer[] {
  const out: Offer[] = [];
  const known = s.head.mode === HeadMode.Open || s.head.mode === HeadMode.Continue;
  const next = s.rounds.find((r) => r.id === s.nextRound);
  const sealed = next && next.state === RoundState.Open && next.id < s.openRound;
  const live = next ? next.wishes.filter((w) => !w.cancelled) : [];
  const retireAt = next && next.wishes.length ? next.wishes[next.wishes.length - 1].refundableAt : 0n;
  if (next && next.state === RoundState.Open && next.wishes.length > 0 && live.length === 0) out.push({ kind: "dispatch", reason: "retire a batch whose wishes were all cancelled" });
  else if (next && sealed && s.activeAttempt === 0n && known && s.price) {
    if (next.available >= s.price) out.push({ kind: "dispatch", reason: `batch ${next.id} is paid for and waiting` });
    else {
      out.push({ kind: "fundShortfall", roundId: next.id, shortfall: s.price - next.available, retireAt });
      if (s.now >= retireAt) out.push({ kind: "retire", roundId: next.id, retireAt });
    }
  }
  for (const v of s.versions) if (!v.jobId) out.push({ kind: "prove", attemptId: v.attemptId, v: v.v, resultHash: v.resultHash });
  const active = s.activeAttempt ? s.attempts[s.activeAttempt.toString()] : undefined;
  const overdue = active && [AttemptStatus.Pending, AttemptStatus.Refused, AttemptStatus.Failed].includes(active.status) && ready(active.sentAt, s.now);
  const cand = s.recoveringRound && s.newestCandidate ? s.attempts[s.newestCandidate.toString()] : undefined;
  if (overdue) out.push({ kind: "skip", reason: `build ${active!.id} was sent over a day ago and has not succeeded` });
  else if (cand && ready(cand.sentAt, s.now)) out.push({ kind: "skip", reason: `the newest recovery build was sent over a day ago` });
  if (s.price && s.head.mode !== HeadMode.NeedsProof) {
    if (overdue) out.push({ kind: "retry", needsParent: false, reason: "pay one new build of the stuck batch" });
    else if (s.head.mode === HeadMode.Unknown && (s.activeAttempt === 0n || overdue)) out.push({ kind: "retry", needsParent: s.versionCount > 0n, reason: "the head is unknown; pay one build from the project's newest job" });
  }
  if (account) {
    const me = account.toLowerCase();
    for (const r of s.rounds) for (const w of r.wishes)
      if (w.contributor.toLowerCase() === me && w.remaining > 0n && s.now >= w.refundableAt) out.push({ kind: "refund", tokenId: w.tokenId, amount: w.remaining });
  }
  return out;
}

export function shortAddr(a: string) { return `${a.slice(0, 6)}…${a.slice(-4)}`; }
export function when(ts: bigint, now: bigint): string {
  const d = Number(ts - now);
  if (d <= 0) return "now";
  const h = Math.floor(d / 3600), m = Math.ceil((d % 3600) / 60);
  return h ? `in ${h}h ${m}m` : `in ${m}m`;
}

/** The one line at the top of the chat: "batch 1 · 0.1 of 0.5 imd · 4 wishes to go". */
/** `short` is the phone form, one line at 320 wide: "batch 1 · 0.1 / 0.5 imd · 4 to go". */
export function progressLine(s: Snapshot | null): { text: string; short: string; pct: number } {
  const open = s?.rounds.find((r) => r.id === s.openRound);
  if (!s || !open) return { text: "reading the contract…", short: "reading the contract…", pct: 0 };
  const avail = open.available;
  if (!s.price) return { text: `batch ${open.id} · ${fmt(avail)} imd · price unavailable`, short: `batch ${open.id} · ${fmt(avail)} imd · no price`, pct: 0 };
  const gap = s.price > avail ? s.price - avail : 0n;
  const pct = Math.min(100, Number((avail * 1000n) / s.price) / 10);
  const n = wishesToGo(gap);
  const tail = gap === 0n ? "full, goes out next" : `${n} ${n === 1n ? "wish" : "wishes"} to go`;
  const shortTail = gap === 0n ? "full" : `${n} to go`;
  return { text: `batch ${open.id} · ${fmt(avail)} of ${fmt(s.price)} imd · ${tail}`, short: `batch ${open.id} · ${fmt(avail)} / ${fmt(s.price)} imd · ${shortTail}`, pct };
}

export type Divider = { text: string; jobId?: string; tone: "ok" | "wait" | "bad" };
/** The thin line that closes each batch in the chat. */
export function roundDivider(r: RoundView, s: Snapshot): Divider {
  const live = r.wishes.filter((w) => !w.cancelled).length;
  const wishes = `${live} ${live === 1 ? "wish" : "wishes"}`;
  if (r.state === RoundState.Built) {
    const v = s.versions.find((x) => x.v === r.version);
    return { text: `version ${r.version} built · ${wishes}`, jobId: v?.jobId || undefined, tone: "ok" };
  }
  if (r.state === RoundState.Skipped) return { text: r.attemptCount === 0 ? `batch ${r.id} retired before it was sent · its imd stays refundable` : `batch ${r.id} was skipped · it did not build`, tone: "bad" };
  if (r.state === RoundState.Sent) {
    const a = s.attempts[r.lastAttempt.toString()];
    if (a && a.status === AttemptStatus.Refused) return { text: `batch ${r.id} failed · the swarm refused a wish · its imd is spent`, tone: "bad" };
    if (a && (a.status === AttemptStatus.Failed || a.status === AttemptStatus.Abandoned)) return { text: `batch ${r.id} failed · the build did not come back`, tone: "bad" };
    return { text: `batch ${r.id} · sent · building`, tone: "wait" };
  }
  if (r.id < s.openRound) return { text: `batch ${r.id} · full · waiting to be sent`, tone: "wait" };
  return { text: `batch ${r.id} · waiting`, tone: "wait" };
}

export type MyState = { text: string; version?: bigint };
/** A wish's state in plain words, for "your wishes". */
export function wishState(w: Wish, r: RoundView | undefined): MyState {
  if (w.cancelled && w.remaining === 0n) return { text: "refunded" };
  if (!r) return { text: `in batch ${w.roundId}` };
  if (r.state === RoundState.Built) return w.cancelled ? { text: "left out of the build · refundable" } : { text: `built into version ${r.version}`, version: r.version };
  if (r.state === RoundState.Skipped) return { text: w.remaining > 0n ? `batch ${r.id} skipped · refundable` : `batch ${r.id} skipped` };
  if (r.state === RoundState.Sent) return { text: `sent in batch ${r.id} · building` };
  return { text: `waiting in batch ${r.id}` };
}

/** Refund is offered only when the contract allows it now: unspent credit, past its day. */
export function canRefund(w: Wish, now: bigint): boolean {
  return w.remaining > 0n && now >= w.refundableAt;
}

/** The token's image as tokenURI returns it (a data: JSON); its own background colour when it has no image. */
export function tokenArt(uri: string | null | undefined): { image: string | null; color: string | null } {
  if (!uri) return { image: null, color: null };
  try {
    let json: any;
    if (uri.startsWith("data:application/json;base64,")) json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(uri.slice(29)), (c) => c.charCodeAt(0))));
    else if (uri.startsWith("data:application/json,")) json = JSON.parse(decodeURIComponent(uri.slice(22)));
    else return { image: null, color: null };
    const img = typeof json.image === "string" && /^(data:image\/(svg\+xml|png|gif|webp)[;,]|https:\/\/)/.test(json.image) ? json.image : null;
    const color = typeof json.background_color === "string" && /^[0-9a-fA-F]{6}$/.test(json.background_color) ? `#${json.background_color}` : null;
    return { image: img, color };
  } catch { return { image: null, color: null }; }
}

/**
 * One contract call through the visitor's wallet: approve exactly what it pulls (only when the
 * allowance is short), simulate, sign, wait for the block, read the outcome from the receipt's own
 * events. The only prompts are the approval and the call itself; nothing asks for a signature.
 * A call that pulls IMD first reads the wallet's IMD balance on the contract's chain: when it is
 * short, it throws ShortBalance before any approval or call is asked for.
 * Client and wallet are passed in, so tests drive it with a local stand-in.
 */
import { parseEventLogs, type Abi, type Address, type Hash } from "viem";
import { erc20Abi } from "./config";
import { fmt } from "./logic";
import { ALREADY_APPROVED, ShortBalance, imdErrorAbi } from "./imd";

const imdAbi = [...erc20Abi, ...imdErrorAbi];

export type Call = { functionName: string; args: unknown[]; approve?: bigint };
export type ClientLike = {
  readContract(a: any): Promise<any>;
  simulateContract(a: any): Promise<{ request: any }>;
  waitForTransactionReceipt(a: { hash: Hash }): Promise<{ status: "success" | "reverted"; logs: any[] }>;
};
export type WalletLike = { writeContract(request: any): Promise<Hash> };
export type Target = { imd: Address; changeme: { address: Address; abi: Abi } };
/**
 * `approved` runs after an approval prompt has settled and before the call is simulated: the state the
 * amount was fixed against may have moved while the wallet was open. It returns the args to send (or
 * nothing to keep them) and throws to stop before the second wallet prompt.
 */
export type Hooks = { step?(text: string): void; signed?(hash: Hash): void; approved?(): Promise<unknown[] | void> };
export type Sent = { hash: Hash; events: { eventName: string; args: Record<string, any> }[] };

export async function sendCall(client: ClientLike, wallet: WalletLike, t: Target, account: Address, call: Call, hooks: Hooks = {}): Promise<Sent> {
  let args = call.args;
  let preApproved = false;
  if (call.approve) {
    const balance: bigint = await client.readContract({ address: t.imd, abi: erc20Abi, functionName: "balanceOf", args: [account] });
    if (balance < call.approve) throw new ShortBalance(balance, call.approve);
    const allowance: bigint = await client.readContract({ address: t.imd, abi: erc20Abi, functionName: "allowance", args: [account, t.changeme.address] });
    preApproved = allowance >= call.approve;
    if (!preApproved) {
      hooks.step?.(`approve exactly ${fmt(call.approve)} imd in your wallet.`);
      const { request } = await client.simulateContract({ account, address: t.imd, abi: imdAbi, functionName: "approve", args: [t.changeme.address, call.approve] });
      const h = await wallet.writeContract(request);
      hooks.step?.("approval sent. waiting for its block…");
      const r = await client.waitForTransactionReceipt({ hash: h });
      const after: bigint = await client.readContract({ address: t.imd, abi: erc20Abi, functionName: "allowance", args: [account, t.changeme.address] });
      if (r.status !== "success" || after < call.approve) throw new Error("the approval did not take effect, so nothing else was sent.");
      if (hooks.approved) {
        hooks.step?.("approval landed. reading the batch again…");
        args = (await hooks.approved()) ?? args;
      }
    }
  }
  hooks.step?.("checking it with the contract…");
  const { request } = await client.simulateContract({ account, address: t.changeme.address, abi: t.changeme.abi, functionName: call.functionName, args });
  hooks.step?.(preApproved ? ALREADY_APPROVED : "confirm in your wallet.");
  const hash = await wallet.writeContract(request);
  hooks.signed?.(hash);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("the transaction reverted on chain; nothing changed.");
  const own = receipt.logs.filter((l: any) => String(l.address).toLowerCase() === t.changeme.address.toLowerCase());
  const events = parseEventLogs({ abi: t.changeme.abi, logs: own }) as any[];
  return { hash, events };
}

/**
 * One contract call through the visitor's wallet: approve exactly what it pulls (only when the
 * allowance is short), simulate, sign, wait for the block, read the outcome from the receipt's own
 * events. The only prompts are the approval and the call itself; nothing asks for a signature.
 * Client and wallet are passed in, so tests drive it with a local stand-in.
 */
import { parseEventLogs, type Abi, type Address, type Hash } from "viem";
import { erc20Abi } from "./config";
import { fmt } from "./logic";

export type Call = { functionName: string; args: unknown[]; approve?: bigint };
export type ClientLike = {
  readContract(a: any): Promise<any>;
  simulateContract(a: any): Promise<{ request: any }>;
  waitForTransactionReceipt(a: { hash: Hash }): Promise<{ status: "success" | "reverted"; logs: any[] }>;
};
export type WalletLike = { writeContract(request: any): Promise<Hash> };
export type Target = { imd: Address; changeme: { address: Address; abi: Abi } };
export type Hooks = { step?(text: string): void; signed?(hash: Hash): void };
export type Sent = { hash: Hash; events: { eventName: string; args: Record<string, any> }[] };

export async function sendCall(client: ClientLike, wallet: WalletLike, t: Target, account: Address, call: Call, hooks: Hooks = {}): Promise<Sent> {
  if (call.approve) {
    const allowance: bigint = await client.readContract({ address: t.imd, abi: erc20Abi, functionName: "allowance", args: [account, t.changeme.address] });
    if (allowance < call.approve) {
      hooks.step?.(`approve exactly ${fmt(call.approve)} imd in your wallet.`);
      const { request } = await client.simulateContract({ account, address: t.imd, abi: erc20Abi, functionName: "approve", args: [t.changeme.address, call.approve] });
      const h = await wallet.writeContract(request);
      hooks.step?.("approval sent. waiting for its block…");
      const r = await client.waitForTransactionReceipt({ hash: h });
      const after: bigint = await client.readContract({ address: t.imd, abi: erc20Abi, functionName: "allowance", args: [account, t.changeme.address] });
      if (r.status !== "success" || after < call.approve) throw new Error("the approval did not take effect, so nothing else was sent.");
    }
  }
  hooks.step?.("checking it with the contract…");
  const { request } = await client.simulateContract({ account, address: t.changeme.address, abi: t.changeme.abi, functionName: call.functionName, args: call.args });
  hooks.step?.("confirm in your wallet.");
  const hash = await wallet.writeContract(request);
  hooks.signed?.(hash);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("the transaction reverted on chain; nothing changed.");
  const own = receipt.logs.filter((l: any) => String(l.address).toLowerCase() === t.changeme.address.toLowerCase());
  const events = parseEventLogs({ abi: t.changeme.abi, logs: own }) as any[];
  return { hash, events };
}

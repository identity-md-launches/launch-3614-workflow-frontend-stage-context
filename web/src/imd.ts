/**
 * The visitor's IMD on the contract's own chain (Ethereum): balance and allowance, read before
 * anything is signed. IMD held on other chains is never read and never counts.
 */
import type { Address } from "viem";
import { erc20Abi } from "./config";
import { fmt, fmtExact } from "./logic";

/** Where "get imd" leads. */
export const GET_IMD = "https://imd.fun";

export type ImdReader = { readContract(a: any): Promise<any> };
export type ImdState = { balance: bigint; allowance: bigint };

export async function readImd(client: ImdReader, imd: Address, account: Address, spender: Address): Promise<ImdState> {
  const [balance, allowance] = await Promise.all([
    client.readContract({ address: imd, abi: erc20Abi, functionName: "balanceOf", args: [account] }) as Promise<bigint>,
    client.readContract({ address: imd, abi: erc20Abi, functionName: "allowance", args: [account, spender] }) as Promise<bigint>,
  ]);
  return { balance, allowance };
}

/** Thrown before any prompt when the wallet holds less IMD on Ethereum than the amount. */
export class ShortBalance extends Error {
  constructor(public balance: bigint, public needed: bigint) {
    super(shortBalanceText(balance, needed));
    this.name = "ShortBalance";
  }
}

/** "this wallet has 0 imd on ethereum. you need 0.4 imd." with the real numbers. */
export function shortBalanceText(balance: bigint, needed: bigint, chain = "ethereum"): string {
  return `this wallet has ${fmt(balance)} imd on ${chain.toLowerCase()}. you need ${fmtExact(needed)} imd.`;
}
export const balanceText = (balance: bigint, chain = "ethereum") => `your balance: ${fmt(balance)} imd on ${chain.toLowerCase()}`;
export const ALREADY_APPROVED = "already approved. confirm the wish in your wallet.";
export const MISSING_APPROVAL = "the approval is missing. send again and approve the exact amount.";
export const REFUSED = "the transaction was refused, nothing was sent.";

/** The IMD token's own custom errors (OpenZeppelin ERC20 v5), found in its deployed bytecode. */
export const IMD_ERRORS = {
  "0xe450d38c": "ERC20InsufficientBalance", // (address sender, uint256 balance, uint256 needed)
  "0xfb8f41b2": "ERC20InsufficientAllowance", // (address spender, uint256 allowance, uint256 needed)
} as const;
export const imdErrorAbi = [
  { type: "error", name: "ERC20InsufficientBalance", inputs: [{ name: "sender", type: "address" }, { name: "balance", type: "uint256" }, { name: "needed", type: "uint256" }] },
  { type: "error", name: "ERC20InsufficientAllowance", inputs: [{ name: "spender", type: "address" }, { name: "allowance", type: "uint256" }, { name: "needed", type: "uint256" }] },
  { type: "error", name: "ERC20InvalidSender", inputs: [{ name: "sender", type: "address" }] },
  { type: "error", name: "ERC20InvalidReceiver", inputs: [{ name: "receiver", type: "address" }] },
  { type: "error", name: "ERC20InvalidApprover", inputs: [{ name: "approver", type: "address" }] },
  { type: "error", name: "ERC20InvalidSpender", inputs: [{ name: "spender", type: "address" }] },
] as const;

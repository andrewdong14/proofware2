import { CreditSwapQuote } from "../utils/types";

/**
 * BondingCurve — Bancor-style continuous liquidity model for credit exchange.
 *
 * Implements the price discovery formulas:
 *   W_a = B_a / T_m                    (adaptor weight)
 *   P   = B_a / (O_m * W_a)            (current price)
 *   CE_a = (1 + T_a/B_a)^W_a - 1       (supply coefficient for buying)
 *   CE_p = (1 + DE_m/B_a)^(1/W_a) - 1  (payout coefficient for selling)
 */
export class BondingCurve {
  public balance: number;       // reserve balance (main credit)
  public outstanding: number;   // outstanding supply (app credit)
  public weight: number;        // connector weight (0-1)

  constructor(initialBalance: number, initialSupply: number, weight: number) {
    if (weight <= 0 || weight > 1) throw new Error("Weight must be in (0, 1]");
    this.balance = initialBalance;
    this.outstanding = initialSupply;
    this.weight = weight;
  }

  /** Current price of app credit in main credit units */
  getPrice(): number {
    return this.balance / (this.outstanding * this.weight);
  }

  /**
   * Calculate how many app credits are issued for a given main credit payment.
   * Uses the Bancor formula: issued = outstanding * ((1 + paid/balance)^weight - 1)
   */
  calculateBuy(mainAmount: number): CreditSwapQuote {
    const ratio = 1 + mainAmount / this.balance;
    const appIssued = this.outstanding * (Math.pow(ratio, this.weight) - 1);

    return {
      fromCredit: "main",
      toCredit: "app",
      inputAmount: mainAmount,
      outputAmount: appIssued,
      price: mainAmount / appIssued,
      gasEstimate: 1240,
    };
  }

  /**
   * Calculate how much main credit is returned for selling app credits.
   * Inverse: returned = balance * (1 - (1 - appAmount/outstanding)^(1/weight))
   */
  calculateSell(appAmount: number): CreditSwapQuote {
    if (appAmount >= this.outstanding) throw new Error("Exceeds supply");
    const ratio = 1 - appAmount / this.outstanding;
    const mainReturned = this.balance * (1 - Math.pow(ratio, 1 / this.weight));

    return {
      fromCredit: "app",
      toCredit: "main",
      inputAmount: appAmount,
      outputAmount: mainReturned,
      price: mainReturned / appAmount,
      gasEstimate: 1240,
    };
  }

  /** Execute a buy and update state */
  executeBuy(mainAmount: number): CreditSwapQuote {
    const quote = this.calculateBuy(mainAmount);
    this.balance += mainAmount;
    this.outstanding += quote.outputAmount;
    return quote;
  }

  /** Execute a sell and update state */
  executeSell(appAmount: number): CreditSwapQuote {
    const quote = this.calculateSell(appAmount);
    this.balance -= quote.outputAmount;
    this.outstanding -= appAmount;
    return quote;
  }

  /**
   * Simulate price over time given a series of buy/sell trades.
   * Returns price history for plotting.
   */
  simulatePriceHistory(
    trades: { type: "buy" | "sell"; amount: number }[],
  ): number[] {
    const prices: number[] = [this.getPrice()];
    for (const trade of trades) {
      if (trade.type === "buy") {
        this.executeBuy(trade.amount);
      } else {
        this.executeSell(trade.amount);
      }
      prices.push(this.getPrice());
    }
    return prices;
  }
}

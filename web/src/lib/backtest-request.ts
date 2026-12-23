/** Body both backtest entries POST to /api/v2/backtest.
 * Local BTC candles on disk cover 2025-06-01 through 2025-10-31.
 */
export const LOCAL_BTC_TIMERANGE = "20250601-20251031";

export function backtestRequestBody(input: {
  dsl: Record<string, unknown>;
  strategyVersionId: string;
  symbols?: string[];
  initialCapital?: number;
  maxOpenTrades?: number;
  stakeAmount?: number;
  timerange?: string;
}) {
  const symbols = input.symbols?.filter(Boolean);
  const initialCapital = input.initialCapital ?? 100000;
  const maxOpenTrades = Math.max(1, input.maxOpenTrades ?? 5);
  const stakeAmount =
    input.stakeAmount != null && input.stakeAmount > 0
      ? input.stakeAmount
      : Math.round(((initialCapital * 0.99) / maxOpenTrades) * 100) / 100;
  return {
    dsl: input.dsl,
    timerange: input.timerange ?? LOCAL_BTC_TIMERANGE,
    symbols: symbols && symbols.length > 0 ? symbols : ["BTC/USDT"],
    initial_capital: initialCapital,
    max_open_trades: maxOpenTrades,
    stake_amount: stakeAmount,
    strategy_version_id: input.strategyVersionId,
    client_request_id: crypto.randomUUID(),
  };
}

import { Position, useReactFlow, type NodeProps } from '@xyflow/react'
import type { DSLError, UniverseDSLConfig } from '../types'
import { NodeShell } from './NodeShell'
import { NodeSelect, NodeText, NodeNumber } from './EditableControls'

const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d', '1w']
const UNIVERSE_MODES = [
  { value: 'explicit', label: '指定标的' },
  { value: 'dynamic_screener', label: '全市场动态池' },
  { value: 'scanner_replay', label: '全市场扫描触发' },
]
const RANK_FACTORS = [
  { value: 'low_vol_quality_momentum', label: '低波质量动量 (Q-Mom)' },
  { value: 'momentum', label: '动量趋势 (Momentum)' },
  { value: 'volume_surge', label: '放量突破' },
  { value: 'rs_leaders', label: '相对强弱 (RS)' },
  { value: 'funding_squeeze', label: '费率挤压' },
  { value: 'oversold_reversal', label: '超卖反抽' },
  { value: 'composite', label: '综合多因子' },
]
const REBALANCE_OPTIONS = [
  { value: '1h', label: '1h' },
  { value: '4h', label: '4h' },
  { value: '12h', label: '12h' },
  { value: '1d', label: '1d' },
  { value: '1w', label: '1w' },
  { value: '1M', label: '1M' },
]

export function SignalInputNode({ id, data, selected }: NodeProps) {
  const { updateNodeData } = useReactFlow()
  const errors = (data.validationErrors ?? []) as DSLError[]
  const invalid = errors.some(e => e.severity === 'error')
  const timeframe = (data.timeframe as string) ?? '1d'
  const symbols = (data.symbols as string[]) ?? ['BTC/USDT']
  const universe = (data.universe as UniverseDSLConfig | undefined)
  const mode = universe?.mode ?? 'explicit'

  const set = (patch: Record<string, unknown>) => updateNodeData(id, patch)
  const setUniverse = (patch: Partial<UniverseDSLConfig>) => {
    const base: UniverseDSLConfig = universe ?? {
      mode: 'dynamic_screener',
      market_id: 'crypto',
      exchange: 'binance',
      filters: { quote_asset: 'USDT', min_24h_volume: 10_000_000, max_spread_bps: 35, exclude_stables: true },
      rank_by: 'volume_surge',
      rank_direction: 'desc',
      top_k: 8,
      rebalance_interval: '4h',
    }
    set({ universe: { ...base, ...patch } })
  }

  const rows = [
    {
      k: '选币模式',
      edit: true,
      v: (
        <NodeSelect
          value={mode}
          ariaLabel="选币模式"
          options={UNIVERSE_MODES}
          onChange={v => {
            if (v === 'explicit') {
              set({ universe: undefined })
            } else {
              setUniverse({ mode: v as UniverseDSLConfig['mode'] })
            }
          }}
        />
      ),
    },
    {
      k: '周期',
      edit: true,
      v: (
        <NodeSelect
          value={timeframe}
          ariaLabel="周期"
          options={TIMEFRAMES.map(t => ({ value: t, label: t }))}
          onChange={v => set({ timeframe: v })}
        />
      ),
    },
    ...(mode === 'explicit'
      ? [
          {
            k: '标的',
            edit: true,
            v: (
              <NodeText
                value={symbols.join(', ')}
                placeholder="BTC/USDT, SOL/USDT"
                ariaLabel="标的"
                commitOnBlur
                onChange={v => set({ symbols: v.split(',').map(s => s.trim()).filter(Boolean) })}
              />
            ),
          },
        ]
      : [
          {
            k: '筛选因子',
            edit: true,
            v: (
              <NodeSelect
                value={universe?.rank_by ?? 'volume_surge'}
                ariaLabel="筛选因子"
                options={RANK_FACTORS}
                onChange={v => setUniverse({ rank_by: v as UniverseDSLConfig['rank_by'] })}
              />
            ),
          },
          {
            k: '持仓池 Top-K',
            edit: true,
            v: (
              <NodeNumber
                value={universe?.top_k ?? 8}
                ariaLabel="Top-K"
                min={1}
                max={50}
                step={1}
                onChange={v => setUniverse({ top_k: Math.min(50, Math.max(1, Math.round(v))) })}
              />
            ),
          },
          {
            k: '换仓周期',
            edit: true,
            v: (
              <NodeSelect
                value={universe?.rebalance_interval ?? '1M'}
                ariaLabel="换仓周期"
                options={REBALANCE_OPTIONS}
                onChange={v => setUniverse({ rebalance_interval: v })}
              />
            ),
          },
          {
            k: '缓冲带 Top',
            edit: true,
            v: (
              <NodeNumber
                value={universe?.hold_rank_buffer ?? Math.max(universe?.top_k ?? 8, 20)}
                ariaLabel="缓冲带排名"
                min={1}
                max={200}
                step={1}
                onChange={v => setUniverse({ hold_rank_buffer: Math.min(200, Math.max(1, Math.round(v))) })}
              />
            ),
          },
          {
            k: '行业上限',
            edit: true,
            v: (
              <NodeNumber
                value={universe?.max_per_sector ?? 2}
                ariaLabel="同行业最大持仓数"
                min={1}
                max={50}
                step={1}
                onChange={v => setUniverse({ max_per_sector: Math.min(50, Math.max(1, Math.round(v))) })}
              />
            ),
          },
        ]),
  ]

  return (
    <NodeShell
      type="signalInput"
      title={mode === 'explicit' ? '信号输入' : '全市场选币输入'}
      dotColor="var(--pa-node-signal)"
      rows={rows}
      selected={selected}
      invalid={invalid}
      errMessage={invalid ? errors[0]?.code : undefined}
      ports={[{ type: 'source', position: Position.Right, id: 'signal' }]}
    />
  )
}

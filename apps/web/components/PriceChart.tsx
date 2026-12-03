"use client";
import { formatPrice } from "@socialtrade/core";
import type { CandlePoint, ChartRange } from "@socialtrade/db/queries";
import { useState, useTransition } from "react";
import { Area, Bar, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLive } from "./LiveProvider";
import { cx } from "./ui";

interface CandleShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: CandlePoint;
}

function CandleShape({ x = 0, y = 0, width = 0, height = 0, payload }: CandleShapeProps) {
  if (!payload) return null;
  const { open, close, high, low } = payload;
  const up = close >= open;
  const color = up ? "#22c55e" : "#f43f5e";
  const range = high - low || 1e-12;
  const ratio = height / range;
  const yOpen = y + (high - open) * ratio;
  const yClose = y + (high - close) * ratio;
  const bodyTop = Math.min(yOpen, yClose);
  const bodyH = Math.max(1, Math.abs(yClose - yOpen));
  const cxm = x + width / 2;
  const bw = Math.max(1, width * 0.7);
  return (
    <g>
      <line x1={cxm} x2={cxm} y1={y} y2={y + height} stroke={color} strokeWidth={1} />
      <rect x={cxm - bw / 2} y={bodyTop} width={bw} height={bodyH} fill={color} rx={0.5} />
    </g>
  );
}

function fmtTime(ts: number, range: ChartRange) {
  const d = new Date(ts);
  if (range === "7D") return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function PriceChart({ symbol, initial, color }: { symbol: string; initial: CandlePoint[]; color: string }) {
  const [range, setRange] = useState<ChartRange>("1D");
  const [mode, setMode] = useState<"line" | "candles">("line");
  const [data, setData] = useState(initial);
  const [pending, start] = useTransition();
  const { prices } = useLive();

  const live = prices[symbol];
  const points = (() => {
    if (!live || data.length === 0) return data;
    const last = data[data.length - 1]!;
    return [...data.slice(0, -1), { ...last, close: live, high: Math.max(last.high, live), low: Math.min(last.low, live) }];
  })();
  const first = points[0]?.open ?? 0;
  const lastClose = points[points.length - 1]?.close ?? 0;
  const up = lastClose >= first;
  const stroke = up ? "#22c55e" : "#f43f5e";

  const load = (r: ChartRange) =>
    start(async () => {
      setRange(r);
      const res = await fetch(`/api/tokens/${encodeURIComponent(symbol)}/chart?range=${r}`);
      setData((await res.json()) as CandlePoint[]);
    });

  const lows = points.map((p) => p.low);
  const highs = points.map((p) => p.high);
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const pad = (max - min) * 0.08 || max * 0.01;

  return (
    <div>
      <div className={cx("h-64 w-full transition-opacity", pending && "opacity-50")} data-testid="price-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`fill-${symbol}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity={0.35} />
                <stop offset="100%" stopColor={stroke} stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="ts" type="category" tickFormatter={(v: number) => fmtTime(v, range)} minTickGap={48} tick={{ fill: "#8a90a6", fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis
              orientation="right"
              domain={[min - pad, max + pad]}
              tickFormatter={(v: number) => formatPrice(v)}
              tick={{ fill: "#8a90a6", fontSize: 11 }}
              width={72}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{ background: "#161924", border: "1px solid #232736", borderRadius: 12, fontSize: 12 }}
              labelFormatter={(v) => new Date(Number(v)).toLocaleString("en-US")}
              formatter={(_v, _n, item) => {
                const p = item.payload as CandlePoint;
                return [`O ${formatPrice(p.open)} H ${formatPrice(p.high)} L ${formatPrice(p.low)} C ${formatPrice(p.close)}`, ""];
              }}
            />
            {mode === "line" ? (
              <Area type="monotone" dataKey="close" stroke={stroke} strokeWidth={2} fill={`url(#fill-${symbol})`} isAnimationActive={false} dot={false} />
            ) : (
              <Bar dataKey={(d: CandlePoint) => [d.low, d.high]} shape={<CandleShape />} isAnimationActive={false} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex items-center gap-2">
        {(["1H", "1D", "7D"] as ChartRange[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => load(r)}
            className={cx("rounded-lg px-3 py-1 text-xs font-semibold", r === range ? "bg-surface-2 text-white" : "text-muted hover:text-white")}
          >
            {r}
          </button>
        ))}
        <div className="ml-auto flex gap-1 rounded-lg bg-surface-2 p-0.5">
          {(["line", "candles"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cx("rounded-md px-2.5 py-1 text-xs capitalize", m === mode ? "text-white" : "text-muted")}
              style={m === mode ? { background: color } : undefined}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

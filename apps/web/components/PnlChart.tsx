"use client";
import { formatUsd } from "@socialtrade/core";
import type { PnlPoint } from "@socialtrade/db/queries";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function PnlChart({ data }: { data: PnlPoint[] }) {
  const last = data[data.length - 1]?.pnl ?? 0;
  const color = last >= 0 ? "#22c55e" : "#f43f5e";
  return (
    <div className="h-44 w-full" data-testid="pnl-chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="pnl-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="ts"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v: number) => new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            minTickGap={40}
            tick={{ fill: "#8a90a6", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis orientation="right" tickFormatter={(v: number) => formatUsd(v, { compact: true })} tick={{ fill: "#8a90a6", fontSize: 11 }} width={64} axisLine={false} tickLine={false} />
          <ReferenceLine y={0} stroke="#232736" />
          <Tooltip
            contentStyle={{ background: "#161924", border: "1px solid #232736", borderRadius: 12, fontSize: 12 }}
            labelFormatter={(v) => new Date(Number(v)).toLocaleString("en-US")}
            formatter={(v) => [formatUsd(Number(v), { sign: true }), "PnL"]}
          />
          <Area type="monotone" dataKey="pnl" stroke={color} strokeWidth={2} fill="url(#pnl-fill)" isAnimationActive={false} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

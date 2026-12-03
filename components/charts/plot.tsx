"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Empty } from "@/components/ui/common";
import type { Point } from "@/types/academic";
export interface Series {
  key: string;
  label: string;
  color?: string;
}
export default function Plot({
  data,
  series,
  line = false,
  ceiling,
}: {
  data: Point[];
  series: Series[];
  line?: boolean;
  ceiling?: number;
}) {
  if (!data.some((p) => series.some((s) => typeof p[s.key] === "number")))
    return (
      <Empty title="Waiting for academic records">
        Values appear after eligible assessments are submitted.
      </Empty>
    );
  const colors = ["#70cfe7", "#8fa9fb", "#a5d4a7", "#edbf88"];
  const axes = (
    <>
      <CartesianGrid stroke="var(--line)" strokeDasharray="3 6" vertical={false} />
      <XAxis dataKey="name" stroke="var(--muted)" fontSize={10} tickLine={false} axisLine={false} />
      <YAxis
        domain={ceiling ? [0, ceiling] : undefined}
        stroke="var(--muted)"
        fontSize={10}
        tickLine={false}
        axisLine={false}
        width={32}
      />
      <Tooltip
        cursor={{ fill: "var(--raised)" }}
        contentStyle={{
          background: "var(--surface-solid)",
          border: "1px solid var(--line-strong)",
          borderRadius: 10,
          color: "var(--text)",
          fontSize: 12,
          boxShadow: "0 22px 50px -26px rgba(0, 0, 0, 0.75)",
        }}
      />
      <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
    </>
  );
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {line ? (
          <LineChart data={data}>
            {axes}
            {series.map((s, i) => (
              <Line
                key={s.key}
                type="monotone"
                strokeWidth={2.5}
                dataKey={s.key}
                name={s.label}
                stroke={s.color ?? colors[i % 4]}
                dot={{ r: 3 }}
              />
            ))}
          </LineChart>
        ) : (
          <BarChart data={data} barGap={3}>
            {axes}
            {series.map((s, i) => (
              <Bar
                key={s.key}
                maxBarSize={32}
                dataKey={s.key}
                name={s.label}
                fill={s.color ?? colors[i % 4]}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

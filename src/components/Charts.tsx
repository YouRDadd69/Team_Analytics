"use client";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

const COLORS = ["#f5b700", "#3ecf8e", "#5aa9ff", "#ff7a59", "#b38bff", "#e8e8e8"];
const axis = { stroke: "#9a9aa2", fontSize: 11 };
const tip = { contentStyle: { background: "#151517", border: "1px solid #2a2a2e", borderRadius: 8 } };

type Row = Record<string, string | number | null>;

export function BarCard({ title, data, x, y, unit }: { title: string; data: Row[]; x: string; y: string; unit?: string }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {data.every((d) => d[y] === null) ? <p className="muted">No data yet.</p> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data}>
            <CartesianGrid stroke="#2a2a2e" vertical={false} />
            <XAxis dataKey={x} {...axis} /><YAxis {...axis} unit={unit} />
            <Tooltip {...tip} />
            <Bar dataKey={y} fill="#f5b700" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function LineCard({ title, data, x, series, reverse }: { title: string; data: Row[]; x: string; series: string[]; reverse?: boolean }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {data.length === 0 ? <p className="muted">No data yet.</p> : (
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data}>
            <CartesianGrid stroke="#2a2a2e" vertical={false} />
            <XAxis dataKey={x} {...axis} /><YAxis {...axis} reversed={reverse} />
            <Tooltip {...tip} />
            {series.length > 1 && <Legend />}
            {series.map((s, i) => (
              <Line key={s} type="monotone" dataKey={s} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 3 }} connectNulls />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function PieCard({ title, data }: { title: string; data: { name: string; value: number }[] }) {
  const has = data.some((d) => d.value > 0);
  return (
    <div className="card">
      <h2>{title}</h2>
      {!has ? <p className="muted">No data yet.</p> : (
        <ResponsiveContainer width="100%" height={240}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" outerRadius={85} label={(e) => e.name}>
              {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip {...tip} formatter={(v) => `${Number(v).toFixed(1)}%`} />
          </PieChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

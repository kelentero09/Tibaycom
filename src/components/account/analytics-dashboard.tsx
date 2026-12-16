'use client';

import { useState } from 'react';
import { Clock, Eye, FileText, Inbox, Minus, Phone, TrendingDown, TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SERIES } from '@/components/admin/charts';
import { cn } from '@/lib/utils';

/** Plain data only: this file runs in the browser and must not import server modules. */
type Counts = { views: number; contacts: number; requests: number; quotationOpens: number; staySeconds: number; stayVisits: number };
type Point = Counts & { key: string; label: string; title: string };
type Props = { unit: 'day' | 'week' | 'month'; periodLabel: string; points: Point[]; current: Counts; previous: Counts };

type MetricId = 'views' | 'stay' | 'contacts' | 'requests' | 'quotationOpens';
type Metric = { id: MetricId; label: string; chartTitle: string; icon: typeof Eye; duration?: boolean; value: (counts: Counts) => number | null };

const average = (counts: Counts) => (counts.stayVisits > 0 ? Math.round(counts.staySeconds / counts.stayVisits) : null);
const METRICS: Metric[] = [
  { id: 'views', label: 'Page visits', chartTitle: 'Page visits', icon: Eye, value: (c) => c.views },
  { id: 'stay', label: 'Avg. time on page', chartTitle: 'Average time on page', icon: Clock, duration: true, value: average },
  { id: 'contacts', label: 'Contact taps', chartTitle: 'Taps on your phone, Messenger and Facebook', icon: Phone, value: (c) => c.contacts },
  { id: 'requests', label: 'Requests', chartTitle: 'Quotation requests received', icon: Inbox, value: (c) => c.requests },
  { id: 'quotationOpens', label: 'Quotations opened', chartTitle: 'Shared quotations opened by clients', icon: FileText, value: (c) => c.quotationOpens },
];

const INK = { axis: '#585e66', grid: '#e7e3da', cursor: '#f1eee7' };
const number = (value: number) => value.toLocaleString('en-PH');
/** 45 → "45s", 120 → "2m", 125 → "2m 5s", 3600 → "1h 0m". */
export function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return seconds % 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds / 60}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}
/** Axis marks at round lengths of time (30s, 1m, 2m…) instead of whatever a count axis would pick (35s, 1m 10s…). */
function cleanDurationTicks(max: number) {
  const step = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((s) => max / s <= 5) ?? 3600;
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}
const show = (metric: Metric, value: number | null) => (value === null ? '—' : metric.duration ? formatDuration(value) : number(value));

function Change({ metric, current, previous }: { metric: Metric; current: number | null; previous: number | null }) {
  const base = 'inline-flex items-center gap-1 text-xs text-muted-foreground';
  if (current === null || previous === null || previous === 0 || current === previous)
    return (
      <span className={base}>
        <Minus className="size-3.5" aria-hidden /> {previous ? 'Same as before' : 'No earlier data'}
      </span>
    );
  const up = current > previous;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={base}>
      <Icon className={cn('size-3.5', up && 'text-success')} aria-hidden />
      {up ? 'Up' : 'Down'} {Math.round((Math.abs(current - previous) / previous) * 100)}% from {show(metric, previous)}
    </span>
  );
}

type Row = { key: string; label: string; title: string; value: number | null };

function ChartTooltip({ active, payload, metric }: { active?: boolean; payload?: { payload: Row }[]; metric: Metric }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-lift">
      <p className="mb-1 text-muted-foreground">{row.title}</p>
      <p className="flex items-center gap-2 tabular-nums">
        <span className="size-2 rounded-full" style={{ background: SERIES.primary }} aria-hidden />
        {metric.label}: <span className="font-semibold">{row.value === null ? 'No visits timed' : show(metric, row.value)}</span>
      </p>
    </div>
  );
}

const axis = { tickLine: false, axisLine: false, tick: { fill: INK.axis, fontSize: 12 } } as const;

/**
 * The member's statistics: five figures for the chosen period, each one a button that puts its own history in the
 * chart below. Counts are drawn as bars (how many per day, week or month); the average stay as a line.
 */
export function AnalyticsDashboard({ unit, periodLabel, points, current, previous }: Props) {
  const [selected, setSelected] = useState<MetricId>('views');
  const metric = METRICS.find((m) => m.id === selected)!;
  const rows: Row[] = points.map((p) => ({ key: p.key, label: p.label, title: p.title, value: metric.value(p) }));
  const empty = rows.every((r) => !r.value);
  const tick = (value: number) => (metric.duration ? formatDuration(value) : number(value));
  const durationTicks = metric.duration ? cleanDurationTicks(Math.max(0, ...rows.map((r) => r.value ?? 0))) : undefined;

  return (
    <div className="grid min-w-0 gap-5">
      <div role="group" aria-label="Choose a figure to chart" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {METRICS.map((m) => {
          const active = m.id === selected;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelected(m.id)}
              className={cn(
                'grid min-w-0 content-start gap-1.5 rounded-xl border bg-background p-4 text-left shadow-card transition-colors hover:border-primary/50',
                active && 'border-primary ring-1 ring-primary',
                // Five tiles in two columns: the last one spans the row on a phone instead of leaving a hole.
                m.id === 'quotationOpens' && 'col-span-2 lg:col-span-1',
              )}
            >
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <m.icon className="size-4 shrink-0" aria-hidden /> {m.label}
              </span>
              <span className="text-3xl font-semibold tabular-nums tracking-tight">{show(m, m.value(current))}</span>
              <Change metric={m} current={m.value(current)} previous={m.value(previous)} />
            </button>
          );
        })}
      </div>

      <section className="min-w-0 rounded-2xl border bg-background p-4 shadow-card sm:p-6" aria-labelledby="chart-title">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="chart-title" className="text-lg font-semibold">
            {metric.chartTitle}
          </h2>
          <p className="text-sm text-muted-foreground">
            {periodLabel}, per {unit}
          </p>
        </div>
        {empty ? (
          <p className="flex h-64 items-center justify-center rounded-lg border border-dashed px-6 text-center text-sm text-muted-foreground">
            {metric.duration ? 'No visits have been timed in this period yet.' : 'Nothing recorded in this period yet. Share your page link or QR code to bring visitors in.'}
          </p>
        ) : (
          <div className="h-64" role="img" aria-label={`${metric.chartTitle} per ${unit}, ${periodLabel.toLowerCase()}. Use “View as table” for exact values.`}>
            <ResponsiveContainer width="100%" height="100%">
              {metric.duration ? (
                <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={INK.grid} />
                  <XAxis dataKey="label" minTickGap={28} {...axis} />
                  <YAxis width={56} tickFormatter={tick} ticks={durationTicks} domain={[0, durationTicks?.at(-1) ?? 'auto']} allowDecimals={false} {...axis} />
                  <Tooltip cursor={{ stroke: INK.axis, strokeWidth: 1 }} content={<ChartTooltip metric={metric} />} />
                  <Line type="linear" dataKey="value" stroke={SERIES.primary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" dot={rows.length <= 31 ? { r: 3, fill: SERIES.primary, stroke: '#fff', strokeWidth: 2 } : false} activeDot={{ r: 5, fill: SERIES.primary, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
                </LineChart>
              ) : (
                <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke={INK.grid} />
                  <XAxis dataKey="label" minTickGap={28} {...axis} />
                  <YAxis width={40} tickFormatter={tick} allowDecimals={false} {...axis} />
                  <Tooltip cursor={{ fill: INK.cursor }} content={<ChartTooltip metric={metric} />} />
                  <Bar dataKey="value" fill={SERIES.primary} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
        <details className="mt-4 text-sm">
          <summary className="w-fit cursor-pointer text-xs text-muted-foreground underline-offset-4 hover:underline">View as table</summary>
          <div className="mt-2 max-h-64 overflow-auto rounded-md border">
            <table className="w-full text-xs tabular-nums">
              <thead className="sticky top-0 bg-subtle text-left">
                <tr>
                  <th scope="col" className="px-3 py-1.5 font-medium capitalize">
                    {unit}
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">
                    {metric.label}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className="border-t">
                    <td className="px-3 py-1.5">{row.title}</td>
                    <td className="px-3 py-1.5 text-right">{show(metric, row.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  );
}

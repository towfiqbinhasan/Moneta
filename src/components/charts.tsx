import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Sector, Tooltip, XAxis, YAxis } from 'recharts';
import type { PieSectorDataItem } from 'recharts/types/polar/Pie';
import { useTranslation } from 'react-i18next';
import { useData } from '@/hooks/useData';

/**
 * Charts. Colour rules: a category always wears its own colour (colour follows
 * the entity, not rank); income/expense use fixed categorical slots 1 and 2;
 * text uses ink tokens, never the series colour.
 */

export const SERIES = { income: '#2a78d6', expense: '#eb6834' };

function TipBox({ label, rows }: { label?: string; rows: { name: string; value: string; color: string }[] }) {
  return (
    <div className="rounded-xl bg-card px-3 py-2 text-xs shadow-lg ring-1 ring-line">
      {label && <div className="mb-1 font-semibold text-ink">{label}</div>}
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 text-ink">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />
          <span className="text-muted">{r.name}</span>
          <span className="ms-auto font-semibold tabular">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Active slice grows outward with a soft halo ring; others fade. */
function ActiveSlice(p: PieSectorDataItem) {
  const { cx, cy, innerRadius = 0, outerRadius = 0, startAngle, endAngle, fill } = p;
  return (
    <g style={{ filter: `drop-shadow(0 4px 10px ${fill}66)` }}>
      <Sector cx={cx} cy={cy} innerRadius={innerRadius - 2} outerRadius={outerRadius + 6} startAngle={startAngle} endAngle={endAngle} fill={fill} cornerRadius={4} />
      <Sector cx={cx} cy={cy} innerRadius={outerRadius + 9} outerRadius={outerRadius + 12} startAngle={startAngle} endAngle={endAngle} fill={fill} opacity={0.45} cornerRadius={2} />
    </g>
  );
}

export function CategoryDonut({ data }: { data: { name: string; value: number; color: string }[] }) {
  const { money } = useData();
  const [active, setActive] = useState<number>();
  const total = data.reduce((a, b) => a + b.value, 0);
  const cur = active !== undefined ? data[active] : undefined;
  return (
    <div className="relative h-44 w-44 shrink-0 [&_*:focus]:outline-none" onMouseLeave={() => setActive(undefined)}>
      <ResponsiveContainer>
        <PieChart>
          <Pie
            data={data} dataKey="value" nameKey="name" innerRadius="60%" outerRadius="86%"
            paddingAngle={data.length > 1 ? 2 : 0} cornerRadius={4} stroke="none"
            activeIndex={active} activeShape={ActiveSlice}
            onMouseEnter={(_, i) => setActive(i)} onClick={(_, i) => setActive(active === i ? undefined : i)}
            animationBegin={0} animationDuration={900} animationEasing="ease-out"
          >
            {data.map((d, i) => <Cell key={d.name} fill={d.color} style={{ opacity: active === undefined || active === i ? 1 : 0.35, transition: 'opacity .25s', cursor: 'pointer' }} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div key={active ?? -1} className="flex max-w-[5.75rem] flex-col items-center gap-0.5 animate-[page-in_.25s_ease-out]">
          {cur ? (
            <>
              {/* Two wrapped lines fit the hole; one truncated line hid most names. */}
              <span className="line-clamp-2 break-words text-[11px] font-semibold leading-tight text-ink">{cur.name}</span>
              <span className="text-sm font-bold tabular text-ink">{money(cur.value, undefined, { compact: true })}</span>
              <span className="rounded-full px-1.5 text-[10px] font-bold tabular text-ink ring-1" style={{ backgroundColor: `${cur.color}33`, ["--tw-ring-color" as string]: cur.color }}>{total > 0 ? Math.round((cur.value / total) * 100) : 0}%</span>
            </>
          ) : (
            <span className="text-sm font-bold tabular text-ink">{money(total, undefined, { compact: true })}</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function DailyBars({ data, height = 160 }: { data: { label: string; value: number; tip: string }[]; height?: number }) {
  const { money } = useData();
  const { t } = useTranslation();
  const [active, setActive] = useState<number>();
  const c = SERIES.expense;
  return (
    <div style={{ height }} className="[&_*:focus]:outline-none" onMouseLeave={() => setActive(undefined)}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barCategoryGap="22%" onMouseMove={(e) => setActive(e?.activeTooltipIndex)}>
          <defs>
            <linearGradient id="daily-bar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c} />
              <stop offset="100%" stopColor={c} stopOpacity={0.45} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="rgb(var(--line))" strokeDasharray="4 6" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} tickMargin={6} />
          <YAxis hide domain={[0, (max: number) => max * 1.1 || 1]} />
          <Tooltip cursor={false} content={({ payload }) => payload?.[0] ? <TipBox label={(payload[0].payload as { tip: string }).tip} rows={[{ name: t('tx.expense'), value: money(Number(payload[0].value)), color: c }]} /> : null} />
          <Bar dataKey="value" fill="url(#daily-bar)" radius={[6, 6, 2, 2]} maxBarSize={26} background={{ fill: 'rgb(var(--ink) / 0.04)', radius: 6 } as object} animationDuration={800} animationEasing="ease-out">
            {data.map((d, i) => (
              <Cell key={d.label + i} style={{ opacity: active === undefined || active === i ? 1 : 0.4, transition: 'opacity .2s', filter: active === i ? `drop-shadow(0 0 6px ${c}99)` : undefined }} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function IncomeExpenseLines({ data, height = 180 }: { data: { label: string; income: number; expense: number }[]; height?: number }) {
  const { money } = useData();
  const { t } = useTranslation();
  const series = (['income', 'expense'] as const).map((k) => ({ k, color: SERIES[k] }));
  return (
    <div style={{ height }} className="[&_*:focus]:outline-none">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 12, right: 12, left: 12, bottom: 0 }}>
          <defs>
            {series.map(({ k, color }) => (
              <linearGradient key={k} id={`ie-${k}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="rgb(var(--line))" strokeDasharray="4 6" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} padding={{ left: 8, right: 8 }} tickMargin={8} />
          <YAxis hide domain={[0, (max: number) => max * 1.15 || 1]} />
          <Tooltip
            cursor={{ stroke: 'rgb(var(--muted) / 0.5)', strokeDasharray: '3 3' }}
            content={({ payload, label }) => payload?.length ? (
              <TipBox label={String(label)} rows={series.map(({ k, color }) => ({ name: t(`tx.${k}`), value: money(Number(payload.find((p) => p.dataKey === k)?.value ?? 0)), color }))} />
            ) : null}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ paddingTop: 6 }} formatter={(v) => <span className="text-xs text-muted">{t(`tx.${v}`)}</span>} />
          {series.map(({ k, color }) => (
            <Area
              key={k} type="monotone" dataKey={k} stroke={color} strokeWidth={2.5} strokeLinecap="round" fill={`url(#ie-${k})`}
              dot={false} activeDot={{ r: 5, fill: color, stroke: 'rgb(var(--card))', strokeWidth: 2, style: { filter: `drop-shadow(0 0 6px ${color})` } }}
              animationDuration={1000} animationEasing="ease-out"
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

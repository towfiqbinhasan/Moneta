import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { addMonths, eachDayOfInterval, endOfMonth, format, parse } from 'date-fns';
import { ChevronLeft, ChevronRight, FileDown, FileSpreadsheet, FileText, Minus, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import { useData } from '@/hooks/useData';
import { Button, Card, Field, Input, PageHeader } from '@/components/ui';
import { db } from '@/db/db';
import { save } from '@/db/repo';
import type { MealMonth } from '@/db/types';
import { parseAmount } from '@/lib/format';
import { isoDay } from '@/lib/period';
import { csvTable, pdfTable, xlsxTable } from '@/lib/export';
import { cx, round, uid } from '@/lib/utils';

/** Totals for one month: meals eaten × rate vs money deposited. balance > 0 = you get money back. */
export function mealSummary(m: Pick<MealMonth, 'days' | 'dayRate' | 'nightRate' | 'deposits'>) {
  let day = 0, night = 0;
  for (const [d, n] of Object.values(m.days)) { day += d; night += n; }
  const cost = day * m.dayRate + night * m.nightRate;
  const deposited = m.deposits.reduce((a, x) => a + x.amount, 0);
  return { day, night, cost, deposited, balance: deposited - cost };
}

/**
 * Mess / hostel meal tracker: count day and night meals per date, record the money
 * paid into the meal fund, set the per-meal rate (usually at month end) and see
 * whether you owe or get money back.
 */
export function MealsPage() {
  const { t } = useTranslation();
  const { money, date } = useData();
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const id = `meal-${month}`;
  const rec = useLiveQuery(() => db.meals.get(id), [id]);
  const blank: Omit<MealMonth, 'createdAt' | 'updatedAt'> = { id, month, dayRate: 0, nightRate: 0, days: {}, deposits: [] };
  const m: MealMonth = rec ?? { ...blank, createdAt: 0, updatedAt: 0 };
  // Read the stored month fresh so fast taps never overwrite each other.
  const put = async (patch: (cur: typeof blank) => Partial<MealMonth>) => {
    const cur = (await db.meals.get(id)) ?? blank;
    await save<MealMonth>('meals', { ...cur, ...patch(cur) });
  };

  const first = parse(month, 'yyyy-MM', new Date());
  const days = eachDayOfInterval({ start: first, end: endOfMonth(first) }).map(isoDay);
  const sum = mealSummary(m);
  // Final list: every day with meals, its cost at the month's rates, then totals and the settlement.
  const balanceLabel = sum.balance >= 0 ? t('meal.refund') : t('meal.payable');
  const head = [t('export.date'), t('meal.dayMeals'), t('meal.nightMeals'), t('meal.total'), t('meal.cost')];
  const table = <C,>(fmt: (v: number) => C) => [
    ...days.filter((d) => m.days[d]).map((d) => {
      const [a, b] = m.days[d];
      return [date(d), a, b, a + b, fmt(a * m.dayRate + b * m.nightRate)];
    }),
    [t('meal.total'), sum.day, sum.night, sum.day + sum.night, fmt(sum.cost)],
    [t('meal.deposited'), '', '', '', fmt(sum.deposited)],
    [balanceLabel, '', '', '', fmt(Math.abs(sum.balance))],
  ];
  const file = `moneta-meals-${month}`;
  const title = `${t('nav.meals')} · ${date(first, 'MMMM yyyy')}`;
  const exportPdf = () => pdfTable(title, [
    [t('meal.dayRate'), money(m.dayRate)], [t('meal.nightRate'), money(m.nightRate)], [t('meal.cost'), money(sum.cost)],
    [t('meal.deposited'), money(sum.deposited)], [balanceLabel, money(Math.abs(sum.balance))],
  ], head, table((v) => money(v)), `${file}.pdf`);

  const [depAmount, setDepAmount] = useState('');
  const [depDate, setDepDate] = useState(isoDay(new Date()));

  const setCount = (d: string, slot: 0 | 1, delta: number) => put((cur) => {
    const next: [number, number] = [...(cur.days[d] ?? [0, 0])];
    next[slot] = Math.max(0, next[slot] + delta);
    const daysNext = { ...cur.days, [d]: next };
    if (!next[0] && !next[1]) delete daysNext[d];
    return { days: daysNext };
  });
  // One tap: 1 day + 1 night meal on every day of the month that has none yet.
  const fillMonth = () => put((cur) => ({ days: Object.fromEntries(days.map((d) => [d, cur.days[d] ?? [1, 1]])) }));

  const addDeposit = () => {
    const amount = parseAmount(depAmount);
    if (!(amount > 0)) return;
    put((cur) => ({ deposits: [...cur.deposits, { id: uid(), amount, date: depDate }] }));
    setDepAmount('');
  };

  const Counter = ({ d, slot }: { d: string; slot: 0 | 1 }) => {
    const v = m.days[d]?.[slot] ?? 0;
    return (
      <div className="flex items-center gap-1">
        {slot === 0 ? <Sun size={14} className="text-amber-500" /> : <Moon size={14} className="text-indigo-500" />}
        <button aria-label="−" onClick={() => setCount(d, slot, -1)} disabled={!v} className="grid h-7 w-7 place-items-center rounded-full bg-ink/5 disabled:opacity-30"><Minus size={14} /></button>
        <span className={cx('w-5 text-center font-semibold tabular', !v && 'text-muted')}>{v}</span>
        <button aria-label="+" onClick={() => setCount(d, slot, 1)} className="grid h-7 w-7 place-items-center rounded-full bg-ink/5"><Plus size={14} /></button>
      </div>
    );
  };

  return (
    <div>
      <PageHeader back title={t('nav.meals')} />
      <div className="mb-3 flex items-center justify-between">
        <button aria-label="prev" onClick={() => setMonth(format(addMonths(first, -1), 'yyyy-MM'))} className="rounded-full p-2 hover:bg-ink/5"><ChevronLeft size={20} /></button>
        <span className="font-semibold">{date(first, 'MMMM yyyy')}</span>
        <button aria-label="next" onClick={() => setMonth(format(addMonths(first, 1), 'yyyy-MM'))} className="rounded-full p-2 hover:bg-ink/5"><ChevronRight size={20} /></button>
      </div>

      <div className="space-y-3">
        <Card>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><div className="text-muted">{t('meal.dayMeals')}</div><div className="text-lg font-bold tabular">{sum.day}</div></div>
            <div><div className="text-muted">{t('meal.nightMeals')}</div><div className="text-lg font-bold tabular">{sum.night}</div></div>
            <div><div className="text-muted">{t('meal.cost')}</div><div className="text-lg font-bold tabular">{money(sum.cost)}</div></div>
            <div><div className="text-muted">{t('meal.deposited')}</div><div className="text-lg font-bold tabular">{money(sum.deposited)}</div></div>
          </div>
          <div className={cx('mt-3 rounded-2xl px-3 py-2 text-center font-semibold', sum.balance >= 0 ? 'bg-emerald-500/10 text-emerald-600' : 'bg-red-500/10 text-red-600')}>
            {sum.balance >= 0 ? t('meal.getBack', { amount: money(sum.balance) }) : t('meal.due', { amount: money(-sum.balance) })}
          </div>
        </Card>

        <Card>
          <div className="mb-2 font-semibold">{t('meal.rate')}</div>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('meal.dayRate')}>
              <Input key={`d${id}${rec?.dayRate}`} inputMode="decimal" defaultValue={m.dayRate || ''} onBlur={(e) => put(() => ({ dayRate: parseAmount(e.target.value) || 0 }))} />
            </Field>
            <Field label={t('meal.nightRate')}>
              <Input key={`n${id}${rec?.nightRate}`} inputMode="decimal" defaultValue={m.nightRate || ''} onBlur={(e) => put(() => ({ nightRate: parseAmount(e.target.value) || 0 }))} />
            </Field>
          </div>
          <div className="mt-1 text-xs text-muted">{t('meal.rateHint')}</div>
        </Card>

        <Card>
          <div className="mb-2 font-semibold">{t('meal.deposits')}</div>
          <div className="flex gap-2">
            <Input inputMode="decimal" value={depAmount} onChange={(e) => setDepAmount(e.target.value)} placeholder={t('meal.amount')} onKeyDown={(e) => e.key === 'Enter' && addDeposit()} />
            <Input type="date" value={depDate} onChange={(e) => setDepDate(e.target.value)} className="!w-40" />
            <Button onClick={addDeposit} aria-label={t('common.add')}><Plus size={18} /></Button>
          </div>
          {m.deposits.map((x) => (
            <div key={x.id} className="mt-2 flex items-center justify-between text-sm">
              <span className="text-muted">{date(x.date)}</span>
              <span className="flex items-center gap-2 font-semibold tabular">{money(x.amount)}
                <button aria-label={t('common.delete')} onClick={() => put((cur) => ({ deposits: cur.deposits.filter((y) => y.id !== x.id) }))} className="text-muted hover:text-red-500"><Trash2 size={14} /></button>
              </span>
            </div>
          ))}
        </Card>

        <Card>
          <div className="mb-2 font-semibold">{t('meal.finalList')}</div>
          {sum.day + sum.night === 0 ? <div className="text-sm text-muted">{t('meal.noMeals')}</div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular">
                <thead><tr className="text-muted">{head.map((h, i) => <th key={h} className={cx('py-1 font-medium', i ? 'text-end' : 'text-start')}>{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {table((v) => money(v)).map((r, i, all) => (
                    <tr key={i} className={i >= all.length - 3 ? 'font-semibold' : ''}>
                      {r.map((v, j) => <td key={j} className={cx('py-1.5', j ? 'text-end' : 'text-start')}>{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="soft" onClick={exportPdf}><FileText size={16} />PDF</Button>
            <Button variant="soft" onClick={() => xlsxTable(head, table((v) => round(v, 2)), `${file}.xlsx`)}><FileSpreadsheet size={16} />Excel</Button>
            <Button variant="soft" onClick={() => csvTable(head, table((v) => round(v, 2)), `${file}.csv`)}><FileDown size={16} />CSV</Button>
          </div>
        </Card>

        <Card className="!py-1">
          <div className="flex items-center justify-between py-2">
            <span className="font-semibold">{t('meal.daily')}</span>
            <Button size="sm" variant="soft" onClick={fillMonth}>{t('meal.fill')}</Button>
          </div>
          <div className="divide-y divide-line">
            {days.map((d) => (
              <div key={d} className="flex items-center justify-between gap-2 py-2">
                <span className={cx('w-16 text-sm', d === isoDay(new Date()) && 'font-bold text-brand')}>{date(d, 'd EEE')}</span>
                <Counter d={d} slot={0} />
                <Counter d={d} slot={1} />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

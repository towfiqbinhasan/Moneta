import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, addMonths, endOfMonth, parseISO, startOfMonth } from 'date-fns';
import { useIsDesktop } from '@/hooks/useMedia';
import { TxTable } from './TxTable';
import { useTranslation } from 'react-i18next';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Lightbulb, Receipt, Scale } from 'lucide-react';
import { accent } from '@/theme/accents';
import { useData } from '@/hooks/useData';
import { Button, EmptyState, Input, PageHeader, Select } from '@/components/ui';
import { EMPTY_FILTER, FilterBar, useFiltered, type TxFilter } from './Filters';
import { TxGroupedList } from './TxList';
import { useQuickAdd } from '../AppShell';
import { totals } from '@/lib/stats';
import { isoDay } from '@/lib/period';
import { toDigits } from '@/lib/format';
import { cx } from '@/lib/utils';

const PAGE = 60;
type DateMode = 'all' | 'month' | 'day' | 'custom';

function monthRange(year: number, month: number) {
  const start = new Date(year, month, 1);
  return { from: isoDay(start), to: isoDay(endOfMonth(start)) };
}

function isFullMonth(from: string, to: string) {
  if (!/^\d{4}-\d{2}-01$/.test(from)) return false;
  return to === isoDay(endOfMonth(parseISO(from)));
}

function modeFromFilter(f: TxFilter): DateMode {
  if (!f.from && !f.to) return 'all';
  if (f.from && f.from === f.to) return 'day';
  if (f.from && f.to && isFullMonth(f.from, f.to)) return 'month';
  return 'custom';
}

export function TransactionsPage() {
  const { t } = useTranslation();
  const { transactions, settings, ctx, money, date } = useData();
  const openAdd = useQuickAdd();
  const [params] = useSearchParams();
  const desktop = useIsDesktop();
  // Deep links from the command palette: /transactions?category=…, ?account=…, ?q=…
  const [filter, setFilter] = useState<TxFilter>({ ...EMPTY_FILTER, q: params.get('q') ?? '', categoryId: params.get('category') ?? '', accountId: params.get('account') ?? '' });
  const [dateMode, setDateMode] = useState<DateMode>('all');
  const [limit, setLimit] = useState(PAGE);
  const list = useFiltered(transactions, filter);
  const tt = totals(list, ctx);

  const applyFilter = (next: TxFilter, nextMode?: DateMode) => {
    setFilter(next);
    setDateMode(nextMode ?? modeFromFilter(next));
    setLimit(PAGE);
  };

  const today = new Date();
  const activeMonthDate = useMemo(() => {
    if (filter.from && /^\d{4}-\d{2}/.test(filter.from)) {
      const [y, m] = filter.from.split('-').map(Number);
      return new Date(y, m - 1, 1);
    }
    return new Date(today.getFullYear(), today.getMonth(), 1);
  }, [filter.from]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeYear = activeMonthDate.getFullYear();
  const activeMonth = activeMonthDate.getMonth();
  const activeDay = filter.from || isoDay(today);

  const years = useMemo(() => {
    const s = new Set<number>([today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1, activeYear]);
    for (const x of transactions) {
      const y = Number(x.date?.slice(0, 4));
      if (Number.isFinite(y) && y > 1900) s.add(y);
    }
    return [...s].sort((a, b) => b - a);
  }, [transactions, activeYear]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickMode = (m: DateMode) => {
    const now = new Date();
    if (m === 'all') return applyFilter({ ...filter, from: '', to: '' }, 'all');
    if (m === 'month') return applyFilter({ ...filter, ...monthRange(now.getFullYear(), now.getMonth()) }, 'month');
    if (m === 'day') {
      const d = isoDay(now);
      return applyFilter({ ...filter, from: d, to: d }, 'day');
    }
    return applyFilter({ ...filter, from: filter.from || isoDay(startOfMonth(now)), to: filter.to || isoDay(now) }, 'custom');
  };

  const shiftMonth = (step: number) => {
    const next = addMonths(new Date(activeYear, activeMonth, 1), step);
    applyFilter({ ...filter, ...monthRange(next.getFullYear(), next.getMonth()) }, 'month');
  };

  const shiftDay = (step: number) => {
    const next = isoDay(addDays(parseISO(activeDay), step));
    applyFilter({ ...filter, from: next, to: next }, 'day');
  };

  return (
    <div>
      <PageHeader title={t('nav.transactions')} subtitle={t('tx.count', { count: list.length })} />
      <FilterBar value={filter} onChange={(f) => applyFilter(f)} />
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {([
            ['all', t('filter.all')],
            ['month', t('period.monthly')],
            ['day', t('period.daily')],
            ['custom', t('period.custom')],
          ] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => pickMode(m)}
              className={cx('h-9 shrink-0 rounded-full px-4 text-xs font-semibold transition-all duration-300 active:scale-95', dateMode === m ? 'bg-brand text-white shadow-[0_6px_18px_-6px_rgb(var(--brand))]' : 'bg-ink/5 text-ink/80 hover:bg-ink/10 hover:text-ink')}
            >
              {label}
            </button>
          ))}
        </div>

        {dateMode === 'month' && (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => shiftMonth(-1)} className="grid h-9 w-9 place-items-center rounded-full bg-ink/5 hover:bg-ink/10" aria-label="prev">
              <ChevronLeft size={16} className="rtl:rotate-180" />
            </button>
            <Select
              aria-label={t('period.monthly')}
              value={activeMonth}
              onChange={(e) => applyFilter({ ...filter, ...monthRange(activeYear, Number(e.target.value)) }, 'month')}
              className="!h-9 !w-auto !appearance-auto !px-3 text-xs font-medium"
            >
              {Array.from({ length: 12 }, (_, m) => (
                <option key={m} value={m}>{date(new Date(activeYear, m, 1), 'MMMM')}</option>
              ))}
            </Select>
            <Select
              aria-label="Year"
              value={activeYear}
              onChange={(e) => applyFilter({ ...filter, ...monthRange(Number(e.target.value), activeMonth) }, 'month')}
              className="!h-9 !w-auto !appearance-auto !px-3 text-xs font-medium tabular"
            >
              {years.map((y) => (
                <option key={y} value={y}>{toDigits(String(y), settings.digitStyle)}</option>
              ))}
            </Select>
            <button type="button" onClick={() => shiftMonth(1)} className="grid h-9 w-9 place-items-center rounded-full bg-ink/5 hover:bg-ink/10" aria-label="next">
              <ChevronRight size={16} className="rtl:rotate-180" />
            </button>
          </div>
        )}

        {dateMode === 'day' && (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => shiftDay(-1)} className="grid h-9 w-9 place-items-center rounded-full bg-ink/5 hover:bg-ink/10" aria-label="prev">
              <ChevronLeft size={16} className="rtl:rotate-180" />
            </button>
            <Input
              type="date"
              aria-label={t('period.daily')}
              value={activeDay}
              onChange={(e) => { if (e.target.value) applyFilter({ ...filter, from: e.target.value, to: e.target.value }, 'day'); }}
              className="!h-9 !w-auto !px-3 text-xs font-medium"
            />
            <button type="button" onClick={() => shiftDay(1)} className="grid h-9 w-9 place-items-center rounded-full bg-ink/5 hover:bg-ink/10" aria-label="next">
              <ChevronRight size={16} className="rtl:rotate-180" />
            </button>
          </div>
        )}

        {dateMode === 'custom' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              type="date"
              aria-label={t('filter.from')}
              value={filter.from}
              onChange={(e) => applyFilter({ ...filter, from: e.target.value }, 'custom')}
              className="!h-9 !w-auto !px-3 text-xs font-medium"
            />
            <span className="text-xs text-muted">–</span>
            <Input
              type="date"
              aria-label={t('filter.to')}
              value={filter.to}
              onChange={(e) => applyFilter({ ...filter, to: e.target.value }, 'custom')}
              className="!h-9 !w-auto !px-3 text-xs font-medium"
            />
          </div>
        )}
      </div>
      {list.length > 0 && (
        <div className="my-3.5 grid grid-cols-2 gap-2.5 text-sm md:grid-cols-4">
          {[
            { label: t('tx.income'), value: money(tt.income), hue: 'emerald', icon: ArrowDownLeft },
            { label: t('tx.expense'), value: money(tt.expense), hue: 'rose', icon: ArrowUpRight },
            { label: t('report.net'), value: money(tt.net, undefined, { sign: true }), hue: tt.net < 0 ? 'rose' : 'sky', icon: Scale, wide: true },
          ].map((k) => {
            const a = accent(k.hue);
            return (
              <div key={k.label} className={cx('m-card relative flex items-center gap-3 overflow-hidden p-3', k.wide && 'hidden md:flex')} style={{ backgroundImage: `linear-gradient(135deg, ${a.soft}, transparent 70%)` }}>
                <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: a.grad }} />
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: a.grad, boxShadow: a.glow }}><k.icon size={18} /></span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: a.text }}>{k.label}</div>
                  <div className="truncate text-base font-bold tabular">{k.value}</div>
                </div>
              </div>
            );
          })}
          <div className="m-card hidden items-center gap-3 border-dashed p-3 md:flex">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-500"><Lightbulb size={18} /></span>
            <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('table.hint')}</div><div className="line-clamp-2 text-xs text-muted">{t('table.hintText')}</div></div>
          </div>
        </div>
      )}
      {list.length === 0 ? (
        <EmptyState
          icon={<Receipt size={36} />}
          title={transactions.length ? t('empty.noMatch') : t('empty.noTx')}
          text={transactions.length ? undefined : t('empty.noTxText')}
          action={!transactions.length && <Button onClick={() => openAdd()}>{t('tx.add')}</Button>}
        />
      ) : (
        <>
          {desktop ? <TxTable txs={list} limit={limit} /> : <TxGroupedList txs={list.slice(0, limit)} />}
          {list.length > limit && (
            <Button variant="soft" block className="mt-4" onClick={() => setLimit(limit + PAGE)}>{t('common.loadMore')}</Button>
          )}
        </>
      )}
    </div>
  );
}

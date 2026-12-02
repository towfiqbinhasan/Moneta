import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Bill, Debt, Settings, Transaction } from '@/db/types';
import { isoDay } from './period';
import { debtLeft } from './stats';
import { isNative, nativeDailyReminder, nativeNotify, nativeNotifyPermission, nativeSaverNudges, type SaverNudgeMsg } from './native';

/**
 * Reminders & motivational saver nudges.
 *  - On Android (Capacitor), the OS schedules repeating notifications across waking hours
 *    even when the app is closed;
 *  - On the web/PWA, timers trigger browser notifications (when permitted) and a sleek
 *    in-app motivational banner while Moneta is open;
 *  - Due bills/debts are always surfaced as in-app alerts on the dashboard.
 */

export type NudgeEvent = SaverNudgeMsg & { summary: string; id: number };
type NudgeListener = (n: NudgeEvent) => void;
const nudgeListeners = new Set<NudgeListener>();
let nudgeSeq = 0;

export function subscribeNudge(fn: NudgeListener) {
  nudgeListeners.add(fn);
  return () => { nudgeListeners.delete(fn); };
}

export function emitNudge(msg: SaverNudgeMsg, summary: string) {
  const ev: NudgeEvent = { ...msg, summary, id: ++nudgeSeq };
  nudgeListeners.forEach((fn) => fn(ev));
}

const NUDGE_COUNT = 10;
const LAST_NUDGE_KEY = 'moneta.lastNudgeAt';
const NUDGE_IDX_KEY = 'moneta.nudgeIdx';

export function getSaverMessages(t: (k: string) => string): SaverNudgeMsg[] {
  return Array.from({ length: NUDGE_COUNT }, (_, i) => ({
    title: t(`saver.m${i}.t`),
    body: t(`saver.m${i}.b`),
    largeBody: t(`saver.m${i}.l`),
  }));
}

function nextNudgeIndex(): number {
  try {
    const idx = (Number(localStorage.getItem(NUDGE_IDX_KEY)) || 0) % NUDGE_COUNT;
    localStorage.setItem(NUDGE_IDX_KEY, String((idx + 1) % NUDGE_COUNT));
    return idx;
  } catch {
    return Math.floor(Math.random() * NUDGE_COUNT);
  }
}

export async function requestPermission(): Promise<boolean> {
  if (isNative) return nativeNotifyPermission().catch(() => false);
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

export async function showNotification(title: string, body: string, largeBody?: string, summaryText?: string) {
  if (isNative) return void nativeNotify(title, body, largeBody, summaryText).catch(() => {});
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body: largeBody ?? body, icon: '/icon-192.png', badge: '/icon-192.png' });
    else new Notification(title, { body: largeBody ?? body, icon: '/icon-192.png' });
  } catch { /* ignore */ }
}

export async function sendMotivationalNudge(t: (k: string) => string, index?: number) {
  const msgs = getSaverMessages(t);
  const msg = msgs[(index ?? nextNudgeIndex()) % msgs.length];
  const summary = t('saver.summary');
  try { localStorage.setItem(LAST_NUDGE_KEY, String(Date.now())); } catch { /* ignore */ }
  emitNudge(msg, summary);
  await showNotification(msg.title, msg.body, msg.largeBody, summary);
}

let timer: number | undefined;
let nudgeTimer: number | undefined;

/** Schedule today's (or tomorrow's) daily reminder while the app is running. */
export function scheduleDailyReminder(s: Settings, title: string, body: string, hasEntryToday: () => Promise<boolean>) {
  window.clearTimeout(timer);
  // A cleared time input gives '' → Invalid Date → setTimeout(NaN) fires instantly in a loop. Treat it as off.
  const enabled = s.dailyReminder.enabled && /^\d{1,2}:\d{2}/.test(s.dailyReminder.time);
  // On a phone the OS schedules it, so it fires even when the app is closed.
  if (isNative) return void nativeDailyReminder(enabled, s.dailyReminder.time, title, body).catch(() => {});
  if (!enabled) return;
  const [h, m] = s.dailyReminder.time.split(':').map(Number);
  const now = new Date();
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  if (at <= now) at.setDate(at.getDate() + 1);
  timer = window.setTimeout(async () => {
    if (!(await hasEntryToday())) showNotification(title, body);
    scheduleDailyReminder(s, title, body, hasEntryToday);
  }, Math.min(at.getTime() - now.getTime(), 2 ** 31 - 1));
}

/** Schedule repeating motivational saver notifications (OS slots on Android, active timer on web). */
export function scheduleSaverNudges(s: Settings, t: (k: string) => string) {
  window.clearTimeout(nudgeTimer);
  const cfg = s.saverNudge ?? { enabled: true, intervalHours: 2 };
  const msgs = getSaverMessages(t);
  const summary = t('saver.summary');
  if (isNative) {
    void nativeSaverNudges(cfg.enabled, cfg.intervalHours, msgs, summary).catch(() => {});
    return;
  }
  if (!cfg.enabled) return;
  const intervalMs = cfg.intervalHours * 3_600_000;
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_NUDGE_KEY)) || 0; } catch { /* ignore */ }
  const elapsed = Date.now() - last;
  const delay = elapsed >= intervalMs ? 2500 : Math.max(10_000, intervalMs - elapsed);
  nudgeTimer = window.setTimeout(() => {
    const hour = new Date().getHours();
    if (hour >= 8 && hour <= 22) void sendMotivationalNudge(t);
    scheduleSaverNudges(s, t);
  }, Math.min(delay, 2 ** 31 - 1));
}

export interface DueItem {
  kind: 'bill' | 'debt';
  id: string;
  name: string;
  amount: number;
  currency: string;
  date: string;
  days: number; // negative = overdue
}

export function dueItems(bills: Bill[], debts: Debt[], today = new Date()): DueItem[] {
  const out: DueItem[] = [];
  for (const b of bills) {
    const days = differenceInCalendarDays(parseISO(b.dueDate), today);
    if (days <= b.remindDaysBefore) out.push({ kind: 'bill', id: b.id, name: b.name, amount: b.amount, currency: b.currency, date: b.dueDate, days });
  }
  for (const d of debts) {
    if (!d.remind || !d.dueDate) continue;
    const { left } = debtLeft(d);
    if (left <= 0) continue;
    const days = differenceInCalendarDays(parseISO(d.dueDate), today);
    if (days <= 3) out.push({ kind: 'debt', id: d.id, name: d.person, amount: left, currency: d.currency, date: d.dueDate, days });
  }
  return out.sort((a, b) => a.days - b.days);
}

export const hasEntryOn = (txs: Transaction[], day = new Date()) => txs.some((t) => t.date.startsWith(isoDay(day)));

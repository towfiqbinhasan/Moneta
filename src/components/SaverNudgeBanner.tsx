import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { subscribeNudge, type NudgeEvent } from '@/lib/notify';
import { BrandMark } from './Brand';

const SHOW_MS = 7500;

/** Floating motivational notification card shown inside the app when a saver nudge fires. */
export function SaverNudgeBanner() {
  const [nudge, setNudge] = useState<NudgeEvent | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const unsub = subscribeNudge((ev) => {
      setNudge(ev);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setNudge((cur) => (cur?.id === ev.id ? null : cur)), SHOW_MS);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, []);

  if (!nudge) return null;

  return (
    <div className="pointer-events-none fixed inset-x-3 top-[max(env(safe-area-inset-top),12px)] z-[65] flex justify-center md:inset-x-auto md:end-6 md:top-20 md:w-[400px]">
      <div
        key={nudge.id}
        role="status"
        className="pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-brand/30 bg-card/95 shadow-[0_20px_50px_-12px_rgba(37,99,255,0.45),0_10px_28px_-8px_rgba(0,0,0,0.45)] backdrop-blur-xl animate-pop"
      >
        <div className="h-1 w-full" style={{ background: 'var(--brand-grad)' }} />
        <div
          aria-hidden
          className="pointer-events-none absolute -end-10 -top-10 h-32 w-32 rounded-full opacity-20 blur-2xl"
          style={{ background: 'var(--brand-grad)' }}
        />
        <div className="relative flex items-start gap-3.5 p-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand/15 ring-1 ring-brand/25">
            <BrandMark size={30} />
          </div>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">
              <Sparkles size={10} />
              <span className="truncate">{nudge.summary}</span>
            </span>
            <div className="mt-1.5 font-sans text-[15px] font-bold leading-snug text-ink">{nudge.title}</div>
            <p className="mt-1 font-sans text-[13px] leading-relaxed text-ink/80">{nudge.largeBody}</p>
          </div>
          <button
            type="button"
            onClick={() => setNudge(null)}
            aria-label="Close"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted transition hover:bg-ink/10 hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>
        <div
          className="h-0.5"
          style={{ background: 'var(--brand-grad)', animation: `nudge-bar ${SHOW_MS}ms linear forwards` }}
        />
      </div>
      <style>{'@keyframes nudge-bar{from{width:100%}to{width:0}}'}</style>
    </div>
  );
}

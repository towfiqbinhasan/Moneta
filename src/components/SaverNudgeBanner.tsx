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
    <div className="pointer-events-none fixed inset-x-3 top-[max(env(safe-area-inset-top),12px)] z-[65] flex justify-center md:inset-x-auto md:end-6 md:top-20 md:w-96">
      <div
        key={nudge.id}
        role="status"
        className="pointer-events-auto m-card relative w-full overflow-hidden border border-brand/25 p-3.5 shadow-2xl animate-pop"
        style={{ background: 'linear-gradient(135deg, rgb(var(--card)) 0%, rgb(var(--brand) / 0.08) 100%)' }}
      >
        <div className="flex items-start gap-3">
          <div className="relative mt-0.5 shrink-0">
            <BrandMark size={36} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand">
              <Sparkles size={11} />
              <span className="truncate">{nudge.summary}</span>
            </div>
            <div className="text-sm font-bold text-ink leading-snug">{nudge.title}</div>
            <p className="mt-1 text-xs leading-relaxed text-muted">{nudge.largeBody}</p>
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
          className="absolute bottom-0 start-0 h-0.5"
          style={{ background: 'var(--brand-grad)', animation: `nudge-bar ${SHOW_MS}ms linear forwards` }}
        />
      </div>
      <style>{'@keyframes nudge-bar{from{width:100%}to{width:0}}'}</style>
    </div>
  );
}

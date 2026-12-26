'use client';

import { useId, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { cn } from '@/lib/utils';

import { axisMax, barPct, compact, smoothPath } from './model';
import { KIND_OPTIONS, topPoint, type GraphKind, type GraphPoint, type GraphSettings } from './graph-model';
import { GraphSettingsMenu } from './GraphSettingsMenu';

export interface GraphStat {
  label: string;
  value: string;
  note?: string;
}

/**
 * The dark sales panel (Figma "New Graphs", row 1): the period's sales on the
 * left, the graph by hour or by day on the right. The same dark teal in light
 * and dark mode, so its colours are written out and not theme tokens.
 */
export function SalesGraphPanel({
  title,
  total,
  change,
  stats,
  points,
  names,
  settings,
  onSettings,
  money,
  loading,
  failed,
  retrying,
  onRetry,
  aside,
}: {
  title: string;
  total: string | null;
  change: string | null;
  stats: GraphStat[];
  points: GraphPoint[];
  /** Words for the legend, e.g. Today / Busiest hour / Yesterday. */
  names: { value: string; top: string; before: string | null };
  settings: GraphSettings;
  onSettings: (next: GraphSettings) => void;
  money: (n: number) => string;
  loading: boolean;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  /** Export, beside the settings button. */
  aside?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0 rounded-[20px] bg-linear-160 from-[#0d5b57] to-[#07302e] p-4 text-white shadow-[0_8px_24px_rgba(7,48,46,0.18)] md:p-6">
      <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-8">
        <div className="min-w-0">
          <h3 className="text-[15px] font-medium text-[#cfe6e3]">{title}</h3>
          <p className="mt-1 text-4xl leading-tight font-semibold tracking-[-0.03em] break-words tabular-nums lg:text-[42px]">
            {total ?? (failed ? '—' : '…')}
          </p>
          {change && <p className="mt-1 text-[13px] text-[#cfe6e3]">{change}</p>}
          <dl className="mt-5 space-y-3 border-t border-white/15 pt-4 max-lg:hidden">
            {stats.map((s) => (
              <div key={s.label}>
                <dt className="text-xs text-[#a3d3cd]">{s.label}</dt>
                <dd className="text-[15px] font-semibold tabular-nums">
                  {s.value}
                  {s.note && <span className="font-normal text-[#cfe6e3]"> · {s.note}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Legend settings={settings} names={names} />
            <div className="flex flex-wrap items-center gap-2 max-md:w-full">
              <KindSwitch value={settings.kind} onChange={(kind) => onSettings({ ...settings, kind })} />
              <div className="flex items-center gap-2 max-md:w-full max-md:[&>button:last-of-type]:flex-1">
                {aside}
                <GraphSettingsMenu value={settings} onApply={onSettings} />
              </div>
            </div>
          </div>
          {failed ? (
            <div role="alert" className="grid h-[250px] place-items-center text-center">
              <div>
                <p className="text-sm font-semibold">The graph could not load</p>
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={retrying}
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-[#11211f] disabled:opacity-60"
                >
                  {retrying ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
                  Try again
                </button>
              </div>
            </div>
          ) : loading ? (
            <div aria-label="Loading the graph" className="h-[250px] animate-pulse rounded-xl bg-white/10" />
          ) : points.length === 0 || points.every((p) => !p.value && !p.before) ? (
            <p className="grid h-[250px] place-items-center text-sm text-[#cfe6e3]">No sales yet.</p>
          ) : (
            <Plot points={points} settings={settings} names={names} money={money} label={title} />
          )}
        </div>
      </div>
    </section>
  );
}

function KindSwitch({ value, onChange }: { value: GraphKind; onChange: (next: GraphKind) => void }) {
  return (
    <div role="group" aria-label="Graph type" className="flex rounded-lg bg-white/12 p-0.5 max-md:w-full">
      {KIND_OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 rounded-md px-3 text-[13px] font-semibold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none max-md:h-10 max-md:flex-1',
            o.value === value ? 'bg-white text-[#11211f]' : 'text-white hover:bg-white/10',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Legend({ settings, names }: { settings: GraphSettings; names: { value: string; top: string; before: string | null } }) {
  const line = settings.kind === 'line';
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#cfe6e3]">
      <li className="flex items-center gap-1.5">
        <span aria-hidden className={cn('w-3', line ? 'h-0.5 bg-[#e9c987]' : 'h-3 rounded-[3px] bg-[#5fb3ab]')} />
        {names.value}
      </li>
      {settings.markTop && !line && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[3px] bg-[#e5c78c]" />
          {names.top}
        </li>
      )}
      {names.before && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className={cn('w-3.5', line ? 'h-0.5 bg-[#84c4bd]' : 'h-[3px] rounded-full bg-white')} />
          {names.before}
        </li>
      )}
    </ul>
  );
}

/** Room for a value over every point; past it the graph scrolls sideways. */
const VALUE_ROOM = 40;

function Plot({
  points,
  settings,
  names,
  money,
  label,
}: {
  points: GraphPoint[];
  settings: GraphSettings;
  names: { value: string; before: string | null };
  money: (n: number) => string;
  label: string;
}) {
  const fade = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const line = settings.kind === 'line';
  const max = axisMax(Math.max(0, ...points.map((p) => Math.max(p.value ?? 0, p.before ?? 0))));
  const top = topPoint(points);
  const chosen = points.find((p) => p.key === picked) ?? null;
  const marked = chosen ?? (settings.markTop && !settings.values ? top : null);
  const at = marked ? points.indexOf(marked) : -1;
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (n: number) => 100 - barPct(n, max);
  const now = points.flatMap((p, i) => (p.value === null ? [] : [{ x: x(i), y: y(p.value) }]));
  const before = points.flatMap((p, i) => (p.before === null ? [] : [{ x: x(i), y: y(p.before) }]));
  const every = Math.ceil(points.length / 12);
  const columns = { gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` };
  const read = (p: GraphPoint) =>
    [p.title, p.value === null ? 'still to come' : money(p.value), p.before !== null && names.before ? `${names.before} ${money(p.before)}` : ''].filter(Boolean).join(', ');

  return (
    <div className="grid grid-cols-[34px_minmax(0,1fr)] gap-x-2">
      <div aria-hidden className="flex h-[250px] flex-col justify-between pt-10 pb-6 text-right text-[11px] text-[#a3d3cd] tabular-nums">
        {[4, 3, 2, 1, 0].map((i) => (
          <span key={i} className="-my-2 leading-4">{compact((max / 4) * i)}</span>
        ))}
      </div>
      <div className="no-scrollbar @container min-w-0 overflow-x-auto overflow-y-hidden">
        <div role="group" aria-label={label} className="relative mr-3 h-[250px] pt-10 pb-6" style={{ minWidth: settings.values ? points.length * VALUE_ROOM : undefined }}>
          <div
            className="relative h-full border-b border-white/25"
            style={settings.grid ? { backgroundImage: 'repeating-linear-gradient(to bottom, rgba(255,255,255,0.12) 0 1px, transparent 1px 25%)' } : undefined}
          >
            {line && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
                <defs>
                  <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#e9c987" stopOpacity="0.35" />
                    <stop offset="1" stopColor="#e9c987" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {before.length > 1 && (
                  <path d={smoothPath(before)} fill="none" stroke="#84c4bd" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                )}
                {now.length > 1 && (
                  <path d={`${smoothPath(now)} L${now[now.length - 1]!.x},100 L${now[0]!.x},100 Z`} fill={`url(#${fade})`} />
                )}
                <path d={smoothPath(now)} fill="none" stroke="#e9c987" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
            <div className="absolute inset-0 grid" style={columns}>
              {points.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-label={read(p)}
                  onMouseEnter={() => setPicked(p.key)}
                  onMouseLeave={() => setPicked(null)}
                  onFocus={() => setPicked(p.key)}
                  onBlur={() => setPicked(null)}
                  onClick={() => setPicked(p.key)}
                  className="group relative flex h-full min-w-0 items-end justify-center rounded-md px-0.5 outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-white"
                >
                  {!line && (
                    <span className="relative block h-full w-full max-w-6">
                      <span
                        className={cn(
                          'absolute inset-x-0 bottom-0 rounded-t-md bg-linear-to-b',
                          settings.markTop && p === top ? 'from-[#f1d9a4] to-[#d8b26a]' : 'from-[#8fd0c9] to-[#3a9a92]',
                        )}
                        // An amount that exists is never drawn as nothing.
                        style={{ height: `${barPct(p.value ?? 0, max)}%`, minHeight: (p.value ?? 0) > 0 ? 3 : 0 }}
                      />
                      {(p.before ?? 0) > 0 && (
                        <span
                          className="absolute -inset-x-px h-[3px] rounded-full bg-white shadow-[0_0_0_1px_rgba(7,48,46,0.55)]"
                          style={{ bottom: `calc(${barPct(p.before!, max)}% - 1px)` }}
                        />
                      )}
                    </span>
                  )}
                  {settings.values && (p.value ?? 0) > 0 && (
                    <span
                      className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[11px] leading-4 font-semibold text-white tabular-nums [text-shadow:0_1px_2px_#07302e]"
                      style={{ bottom: `calc(${Math.max(barPct(p.value!, max), barPct(p.before ?? 0, max))}% + 5px)` }}
                    >
                      {compact(p.value!)}
                    </span>
                  )}
                </button>
              ))}
            </div>
            {marked && (
              <>
                {line && marked.value !== null && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0a423f] bg-[#f1d9a4]"
                    style={{ left: `${x(at)}%`, top: `${y(marked.value)}%` }}
                  />
                )}
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute z-10 rounded-md bg-white px-2 py-1 text-[11px] leading-4 font-semibold whitespace-nowrap text-[#11211f] tabular-nums shadow-md',
                    // Kept inside the graph at both ends.
                    x(at) < 22 ? '-translate-x-3' : x(at) > 78 ? '-translate-x-[calc(100%-12px)]' : '-translate-x-1/2',
                  )}
                  style={{ left: `${x(at)}%`, bottom: chosen ? 'calc(100% + 4px)' : `calc(${Math.max(barPct(marked.value ?? 0, max), barPct(marked.before ?? 0, max))}% + 8px)` }}
                >
                  {chosen ? (
                    <>
                      <span className="font-normal">{marked.title}: </span>
                      {marked.value === null ? 'to come' : money(marked.value)}
                      {marked.before !== null && names.before && <span className="font-normal"> · {names.before} {money(marked.before)}</span>}
                    </>
                  ) : (
                    money(marked.value ?? 0)
                  )}
                </span>
              </>
            )}
          </div>
          <div aria-hidden className="absolute inset-x-0 bottom-0 grid text-center text-[11px] leading-5 text-[#a3d3cd]" style={columns}>
            {points.map((p, i) => (
              <span key={p.key} className={cn('min-w-0 overflow-visible whitespace-nowrap', points.length > 7 && (i / every) % 2 === 1 && '@max-2xl:invisible')}>
                {i % every === 0 ? p.label : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

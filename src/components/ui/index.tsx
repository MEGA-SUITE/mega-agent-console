import { MEGA_ICON_PATHS } from '../common/MegaIcons';
import { useId, type ReactNode, type ButtonHTMLAttributes } from 'react';
import * as D from '@radix-ui/react-dialog';
import * as M from '@radix-ui/react-dropdown-menu';
import * as T from '@radix-ui/react-tooltip';
import * as R from '@radix-ui/react-tabs';
import { useTheme } from '../../theme/useTheme';
import { ambientBus } from '../ambient/ambientBus';
import { useAmbientBus } from '../ambient/useAmbientBus';
import type { CalculationStatus, DrawingStatus, DataProvenance, ErrorKind } from '../../data/view';
export function CornerTicks() { return <span className="p0-ticks" aria-hidden="true"/>; }
export function Plate({ title, caption, children }: {
    title: string;
    caption?: string;
    children: ReactNode;
}) { const id = useId(); return <section className="p0-ui p0-plate" aria-labelledby={id}><CornerTicks />{caption && <div className="p0-caption">{caption}</div>}<h2 className="p0-heading" id={id}>{title}</h2>{children}</section>; }
export const Card = Plate;
const labels = { queued: 'Queued', running: 'Running', completed: 'Completed', failed: 'Failed', not_generated: 'Not generated', generating: 'Generating', generated: 'Generated', unknown: 'Unknown' };
export function StatusBadge({ status, kind }: {
    status: CalculationStatus | DrawingStatus;
    kind: 'calculation' | 'drawing';
}) { return <span className="p0-ui p0-badge" data-status={status} aria-label={`${kind}: ${labels[status]}`}>{labels[status]}</span>; }
export function FreshnessChip({ provenance: p }: {
    provenance: DataProvenance;
}) { return <span className="p0-ui p0-chip">{p.source}{p.completeness === 'partial' ? ' · Partial dataset' : ''}{p.observedAt && Number.isFinite(p.observedAt.getTime()) ? ` · Observed ${p.observedAt.toISOString()}` : ''}</span>; }
export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) { return <button type="button" {...props} className={`p0-ui p0-button p0-${variant} ${className}`}/>; }
export function IconButton({ label, children, ...props }: Omit<Parameters<typeof Button>[0], 'aria-label'> & {
    label: string;
}) { return <Button {...props} aria-label={label}>{children}</Button>; }
export function Chip({ children }: {
    children: ReactNode;
}) { return <span className="p0-ui p0-chip">{children}</span>; }
export function FilterChip({ selected, children, ...props }: Parameters<typeof Button>[0] & {
    selected: boolean;
}) { return <Button {...props} aria-pressed={selected}>{children}</Button>; }
function Scope({ children }: {
    children: ReactNode;
}) { const { theme } = useTheme(); const { motionPref } = useAmbientBus(); return <div className="mega-app p0-portal" data-theme={theme} data-motion={motionPref}>{children}</div>; }
export function Tooltip({ label, children }: {
    label: string;
    children: ReactNode;
}) { return <T.Provider><T.Root><T.Trigger asChild>{children}</T.Trigger><T.Portal><Scope><T.Content className="p0-ui p0-popup" sideOffset={6}>{label}<T.Arrow /></T.Content></Scope></T.Portal></T.Root></T.Provider>; }
export function Menu({ label, items }: {
    label: string;
    items: readonly {
        label: string;
        onSelect: () => void;
        disabled?: boolean;
    }[];
}) { return <M.Root><M.Trigger asChild><Button>{label}</Button></M.Trigger><M.Portal><Scope><M.Content className="p0-ui p0-popup" sideOffset={6}>{items.map((item, i) => <M.Item className="p0-menu-item" key={i} disabled={item.disabled} onSelect={item.onSelect}>{item.label}</M.Item>)}</M.Content></Scope></M.Portal></M.Root>; }
export function Dialog({ trigger, title, description, children }: {
    trigger: string;
    title: string;
    description: string;
    children: ReactNode;
}) { const id = useId(); return <D.Root><D.Trigger asChild><Button>{trigger}</Button></D.Trigger><D.Portal><Scope><D.Overlay className="p0-overlay"/><D.Content className="p0-ui p0-dialog" aria-labelledby={id}><D.Title id={id}>{title}</D.Title><D.Description>{description}</D.Description>{children}<D.Close asChild><Button>Close</Button></D.Close></D.Content></Scope></D.Portal></D.Root>; }
export function Tabs({ label, items }: {
    label: string;
    items: readonly {
        value: string;
        label: string;
        content: ReactNode;
    }[];
}) { return <R.Root defaultValue={items[0]?.value} className="p0-ui"><R.List aria-label={label}>{items.map(i => <R.Trigger className="p0-button" key={i.value} value={i.value}>{i.label}</R.Trigger>)}</R.List>{items.map(i => <R.Content key={i.value} value={i.value}>{i.content}</R.Content>)}</R.Root>; }
export function Skeleton({ label = 'Loading' }: {
    label?: string;
}) { return <div role="status" aria-label={label} className="p0-ui p0-skeleton">{label}</div>; }
export function EmptyState({ title, description, action }: {
    title: string;
    description: string;
    action?: ReactNode;
}) { return <div className="p0-ui p0-empty p0-paper"><h3>{title}</h3><p>{description}</p>{action}</div>; }
const errors: Record<ErrorKind, string> = { network: 'Network connection failed', http: 'Request failed', auth: 'Sign in required', forbidden: 'Access denied', server: 'Server error', unknown: 'Unable to load data' };
export function ErrorState({ kind, onRetry }: {
    kind: ErrorKind;
    onRetry?: () => void;
}) { return <div role="alert" className="p0-ui p0-empty"><h3>{errors[kind]}</h3>{onRetry && <Button onClick={onRetry}>Retry</Button>}</div>; }
export function Sparkline({ values, label }: {
    values: readonly number[];
    label: string;
}) { const good = values.filter(Number.isFinite), min = Math.min(...good), range = Math.max(...good) - min || 1; return <svg role="img" aria-label={label} viewBox="0 0 160 40" className="p0-ui p0-sparkline"><title>{label}</title>{good.length > 0 && <polyline fill="none" stroke="currentColor" strokeWidth="2" points={good.map((v, i) => `${good.length === 1 ? 80 : i * 156 / (good.length - 1) + 2},${38 - (v - min) * 36 / range}`).join(' ')}/>}</svg>; }
export interface DistributionSegment {
    label: string;
    value: number;
}
export function DistributionBar({ segments, label }: {
    segments: readonly DistributionSegment[];
    label: string;
}) { const valid = segments.map(s => ({ ...s, value: Number.isFinite(s.value) && s.value > 0 ? s.value : 0 })); return <div className="p0-ui" role="img" aria-label={`${label}: ${valid.map(s => `${s.label} ${s.value}`).join(', ')}`}><div className="p0-distribution">{valid.map((s, i) => <span key={i} style={{ flex: s.value || 0, background: `var(--app-${['blue', 'copper', 'green', 'gold', 'red'][i % 5]})` }}/>)}</div></div>; }
export const SegmentedStatusBar = DistributionBar;
export function ThemeSelector() { const { preference, setPreference } = useTheme(); const id = useId(); return <fieldset className="p0-ui p0-selector" role="radiogroup" aria-label="Theme"><legend>Theme</legend>{(['light', 'dark', 'system'] as const).map(p => <label key={p}><input type="radio" name={id} checked={preference === p} onChange={() => setPreference(p)}/>{p[0].toUpperCase() + p.slice(1)}</label>)}</fieldset>; }
export function MotionPreference() { const { motionPref } = useAmbientBus(); const id = useId(); return <fieldset className="p0-ui p0-selector" role="radiogroup" aria-label="Motion preference"><legend>Motion</legend>{(['auto', 'on', 'off'] as const).map(p => <label key={p}><input type="radio" name={id} checked={motionPref === p} onChange={() => ambientBus.setMotionPref(p)}/>{p[0].toUpperCase() + p.slice(1)}</label>)}</fieldset>; }
/** Technical outline icons from the preview vocabulary; currentColor follows scoped theme. */
export function ModuleIcon({ kind, label }: {
    kind: 'hx' | 'shop' | 'site' | 'jobs' | 'home' | 'agent' | 'analytics';
    label?: string;
}) { const paths = { hx: MEGA_ICON_PATHS.heatExchanger, shop: MEGA_ICON_PATHS.shopTank, site: MEGA_ICON_PATHS.siteTank, jobs: MEGA_ICON_PATHS.jobsRegister, home: MEGA_ICON_PATHS.commandCenter, agent: 'M3 4h18v13H3z M8 21h8 M12 17v4', analytics: 'M3 3v18h18 M7 16v-4 M12 16V6 M17 16V9' }; return <svg className="p0-ui p0-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}><path d={paths[kind]}/></svg>; }

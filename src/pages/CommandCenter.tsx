import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS } from '../components/Layout';
import type { BillingModel, IndustryVertical, Project, ScopeItem } from '../types';

const FILTER_PILLS: { value: IndustryVertical | 'all'; label: string }[] = [
  { value: 'all', label: 'All Industries' },
  { value: 'marketing_creative', label: 'Marketing & Creative' },
  { value: 'dev_ai_automation', label: 'Software, Dev & AI' },
  { value: 'msp_it', label: 'MSP & IT' },
  { value: 'accounting_cfo', label: 'Accounting & CFO' },
];

const BILLING_MODEL_LABELS: Record<BillingModel, string> = {
  fixed_milestone: 'Fixed Milestone',
  retainer_sla: 'Retainer / SLA',
  advisory_hourly: 'Advisory Hours',
};

function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatUtcCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function getHighestBurnItem(project: Project): {
  item: ScopeItem | null;
  percent: number;
} {
  const measurable = project.scope_items.filter(
    (item) => item.category !== 'exclusion' && item.limit_count > 0,
  );
  if (measurable.length === 0) {
    return { item: null, percent: 0 };
  }

  let topItem = measurable[0];
  let topPercent = (topItem.used_count / topItem.limit_count) * 100;

  for (let i = 1; i < measurable.length; i += 1) {
    const candidate = measurable[i];
    const pct = (candidate.used_count / candidate.limit_count) * 100;
    if (pct > topPercent) {
      topPercent = pct;
      topItem = candidate;
    }
  }

  return { item: topItem, percent: Math.round(topPercent) };
}

export function CommandCenter() {
  const { state, isLoading, chainStatus, verticalFilter, setVerticalFilter } =
    useApp();
  const navigate = useNavigate();

  const currency = state?.workspace.default_currency ?? 'USD';

  const filteredProjects = useMemo(() => {
    if (!state) return [];
    if (verticalFilter === 'all') return state.projects;
    return state.projects.filter((p) => p.vertical === verticalFilter);
  }, [state, verticalFilter]);

  const filteredChangeOrders = useMemo(() => {
    if (!state) return [];
    if (verticalFilter === 'all') return state.changeOrders;
    const projectIds = new Set(filteredProjects.map((p) => p.id));
    return state.changeOrders.filter((co) => projectIds.has(co.project_id));
  }, [state, verticalFilter, filteredProjects]);

  const watchlistRows = useMemo(() => {
    return filteredProjects
      .map((project) => {
        const burn = getHighestBurnItem(project);
        return { project, topItem: burn.item, burnPercent: burn.percent };
      })
      .sort((a, b) => b.burnPercent - a.burnPercent);
  }, [filteredProjects]);

  const recentAuditEvents = useMemo(() => {
    if (!state) return [];
    return [...state.auditLogs].reverse().slice(0, 8);
  }, [state]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-72 rounded-md bg-[var(--bg-surface)] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-32 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 h-96 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
          <div className="lg:col-span-5 h-96 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
        </div>
      </div>
    );
  }

  // KPI 1: Unbilled Scope Caught
  const totalCaughtValue = filteredChangeOrders.reduce(
    (sum, co) => sum + co.price_delta,
    0,
  );
  const recoveredApprovedValue = filteredChangeOrders
    .filter(
      (co) => co.status === 'APPROVED' || co.status === 'BILLED_AND_LOGGED',
    )
    .reduce((sum, co) => sum + co.price_delta, 0);
  const pendingValue = filteredChangeOrders
    .filter(
      (co) =>
        co.status === 'DETECTED' ||
        co.status === 'DRAFTED' ||
        co.status === 'SENT_TO_CLIENT',
    )
    .reduce((sum, co) => sum + co.price_delta, 0);

  // KPI 2: Change Order Win Rate
  const approvedOrders = filteredChangeOrders.filter(
    (co) => co.status === 'APPROVED' || co.status === 'BILLED_AND_LOGGED',
  );
  const eligibleWinRateOrders = filteredChangeOrders.filter(
    (co) =>
      co.status === 'SENT_TO_CLIENT' ||
      co.status === 'APPROVED' ||
      co.status === 'DECLINED' ||
      co.status === 'BILLED_AND_LOGGED',
  );
  const winRatePercent =
    eligibleWinRateOrders.length > 0
      ? Math.round((approvedOrders.length / eligibleWinRateOrders.length) * 100)
      : 0;

  // KPI 3: Guarded Engagements
  const lockedProjects = filteredProjects.filter((p) => p.status === 'locked');
  const protectedContractValue = lockedProjects.reduce(
    (sum, p) => sum + p.base_value,
    0,
  );

  // KPI 4: Audit Chain Status
  const isChainValid = chainStatus ? chainStatus.isValid : true;
  const totalBlocks = chainStatus?.totalBlocks ?? state.auditLogs.length;

  return (
    <div className="space-y-6">
      {/* Header Row & Industry Filter Controls */}
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Command Center
          </h1>
          <p className="text-sm text-[var(--text-muted)] max-w-2xl">
            Real-time scope protection, change-order recovery, and cryptographic
            audit integrity.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter dashboard by industry"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_PILLS.map((pill) => {
            const active = verticalFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setVerticalFilter(pill.value)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--brand-accent)',
                        borderColor: 'var(--brand-accent)',
                      }
                    : undefined
                }
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <section
        aria-label="Key scope protection metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* KPI 1: Unbilled Scope Caught */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Unbilled Scope Caught
          </div>
          <div className="mt-2 font-mono text-2xl sm:text-[26px] font-semibold text-[var(--text-primary)] tabular-nums">
            {formatCurrency(totalCaughtValue, currency)}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums">
            <span className="text-emerald-500">
              {formatCurrency(recoveredApprovedValue, currency)} Recovered
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              ·
            </span>
            <span className="text-amber-500">
              {formatCurrency(pendingValue, currency)} Pending
            </span>
          </div>
        </div>

        {/* KPI 2: Change Order Win Rate */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Change Order Win Rate
          </div>
          <div className="mt-2 font-mono text-2xl sm:text-[26px] font-semibold text-[var(--text-primary)] tabular-nums">
            {eligibleWinRateOrders.length > 0 ? `${winRatePercent}%` : '—'}
          </div>
          <div className="mt-2.5 text-xs text-[var(--text-muted)] tabular-nums">
            <span className="font-mono text-[var(--text-primary)]">
              {approvedOrders.length}/{eligibleWinRateOrders.length}
            </span>{' '}
            approved of sent ·{' '}
            <span className="font-mono">{filteredChangeOrders.length}</span>{' '}
            total orders
          </div>
        </div>

        {/* KPI 3: Guarded Engagements */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Guarded Engagements
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl sm:text-[26px] font-semibold text-[var(--text-primary)] tabular-nums">
              {lockedProjects.length}
            </span>
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              / {filteredProjects.length} locked SOWs
            </span>
          </div>
          <div className="mt-2.5 text-xs text-[var(--text-muted)] font-mono tabular-nums">
            {formatCurrency(protectedContractValue, currency)} protected base
          </div>
        </div>

        {/* KPI 4: Audit Chain Status */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Audit Chain Status
          </div>
          <div className="mt-2 flex items-center gap-2">
            {isChainValid ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>VERIFIED</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-mono font-semibold text-rose-600 dark:text-rose-400">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>TAMPER DETECTED</span>
              </span>
            )}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono text-[var(--text-muted)] tabular-nums">
              {totalBlocks} SHA-256 blocks
            </span>
            <Link
              to="/audit-vault"
              className="font-medium text-[var(--brand-accent)] hover:underline whitespace-nowrap"
            >
              Inspect →
            </Link>
          </div>
        </div>
      </section>

      {/* 2-Column Workspace: Watchlist (7 cols) + Live Audit Feed (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Scope & SLA Burn Watchlist */}
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Scope &amp; SLA Burn Watchlist
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Engagements ordered by highest deliverable or SLA utilization.
              </p>
            </div>
            <Link
              to="/projects"
              className="text-xs font-medium text-[var(--brand-accent)] hover:underline whitespace-nowrap shrink-0"
            >
              Manage SOWs →
            </Link>
          </div>

          {watchlistRows.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No engagements match this industry filter
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Switch back to All Industries or create a new engagement in
                Scope Guard.
              </p>
              <button
                type="button"
                onClick={() => setVerticalFilter('all')}
                className="mt-2 inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                Show All Industries
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {watchlistRows.map(({ project, topItem, burnPercent }) => {
                const isExceeded =
                  burnPercent >= 100 || topItem?.status === 'exceeded';
                const isAtRisk = !isExceeded && burnPercent >= 75;
                const barWidth = Math.min(100, Math.max(0, burnPercent));

                const barColorClass = isExceeded
                  ? 'bg-rose-500'
                  : isAtRisk
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';

                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() =>
                      navigate(`/projects?selected=${encodeURIComponent(project.id)}`)
                    }
                    className="w-full text-left px-5 py-4 hover:bg-[var(--bg-elevated)]/60 transition-colors cursor-pointer group"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand-accent)] transition-colors">
                            {project.client_name}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] rounded px-1.5 py-0.5">
                            {project.current_version}
                          </span>
                          {project.status === 'locked' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              <Lock className="h-3 w-3" />
                              Locked
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              Draft
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] truncate">
                          {project.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] pt-0.5">
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[var(--text-primary)]">
                            {INDUSTRY_LABELS[project.vertical]}
                          </span>
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5">
                            {BILLING_MODEL_LABELS[project.billing_model]}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatCurrency(project.base_value, currency)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                        {isExceeded && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 whitespace-nowrap">
                            <AlertTriangle className="h-3 w-3" />
                            Exceeded
                          </span>
                        )}
                        {isAtRisk && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                            <AlertTriangle className="h-3 w-3" />
                            At Risk
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 text-[var(--text-muted)] group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </div>

                    {/* Highest-Utilization Scope Item Progress Bar */}
                    {topItem ? (
                      <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]/70">
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <span className="text-[var(--text-muted)] truncate">
                            {topItem.title}
                          </span>
                          <span className="font-mono text-[11px] font-medium text-[var(--text-primary)] tabular-nums shrink-0">
                            {topItem.used_count} / {topItem.limit_count}{' '}
                            {topItem.unit_label} ({burnPercent}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${barColorClass}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 text-[11px] text-[var(--text-muted)]">
                        No quota-tracked scope items defined yet.
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Unified Live Audit Feed */}
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Unified Live Audit Feed
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Latest 8 hash-chained events across app, portal, and webhooks.
              </p>
            </div>
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              {state.auditLogs.length} total
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {recentAuditEvents.map((event) => (
              <div key={event.id} className="px-5 py-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                      #{String(event.block_index).padStart(2, '0')}
                    </span>
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-primary)] truncate">
                      {event.event_type}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                    {event.source}
                  </span>
                </div>

                <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
                  {event.summary}
                </p>

                <div className="flex items-center justify-between gap-2 pt-0.5 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                  <span>{formatUtcCompact(event.created_at_utc)}</span>
                  <span title={event.event_hash}>
                    sha256:{event.event_hash.slice(0, 12)}…
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 px-5 py-3">
            <Link
              to="/audit-vault"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-accent)] hover:underline"
            >
              <span>View Full Audit Vault</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

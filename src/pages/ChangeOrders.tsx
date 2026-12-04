import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileCheck2,
  FileDiff,
  Radar,
  Receipt,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS } from '../components/Layout';
import type {
  ChangeOrder,
  ChangeOrderStatus,
  CreepClassification,
  Project,
} from '../types';

const STATUS_FILTERS: { value: ChangeOrderStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'DETECTED', label: 'Detected' },
  { value: 'DRAFTED', label: 'Drafted' },
  { value: 'SENT_TO_CLIENT', label: 'Sent to Client' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'DECLINED', label: 'Declined' },
  { value: 'BILLED_AND_LOGGED', label: 'Billed & Logged' },
];

const LIFECYCLE_STEPS: { status: ChangeOrderStatus; label: string }[] = [
  { status: 'DETECTED', label: 'Detected' },
  { status: 'DRAFTED', label: 'Drafted' },
  { status: 'SENT_TO_CLIENT', label: 'Sent to Client' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'BILLED_AND_LOGGED', label: 'Billed & Logged' },
];

const STATUS_STYLES: Record<ChangeOrderStatus, string> = {
  DETECTED:
    'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  DRAFTED: 'border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-400',
  SENT_TO_CLIENT:
    'border-indigo-500/35 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
  APPROVED:
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  DECLINED: 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  BILLED_AND_LOGGED:
    'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
};

const CLASSIFICATION_STYLES: Record<
  CreepClassification,
  { label: string; badgeClass: string }
> = {
  OUT_OF_SCOPE: {
    label: 'OUT OF SCOPE',
    badgeClass:
      'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  },
  GRAY_AREA: {
    label: 'GRAY AREA',
    badgeClass:
      'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  IN_SCOPE: {
    label: 'IN SCOPE',
    badgeClass:
      'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
};

const CHANNEL_LABELS: Record<ChangeOrder['source_channel'], string> = {
  email: 'Email',
  slack: 'Slack',
  ticket: 'Support Ticket',
  meeting_note: 'Meeting Note',
  whatsapp: 'WhatsApp',
};

function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function incrementSowVersion(version: string): string {
  const match = version.match(/^v?(\d+)\.(\d+)$/i);
  if (!match) {
    return `${version}.1`;
  }
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  return `v${major}.${minor + 1}`;
}

function getLifecycleStepIndex(status: ChangeOrderStatus): number {
  const idx = LIFECYCLE_STEPS.findIndex((step) => step.status === status);
  return idx >= 0 ? idx : 2;
}

export function ChangeOrders() {
  const {
    state,
    isLoading,
    verticalFilter,
    updateChangeOrder,
    updateProject,
    appendAuditEvent,
    addToast,
  } = useApp();

  const navigate = useNavigate();

  const [statusFilter, setStatusFilter] = useState<ChangeOrderStatus | 'ALL'>(
    'ALL',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [messageDraft, setMessageDraft] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [transitioning, setTransitioning] = useState<boolean>(false);

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    if (!state) return map;
    for (const project of state.projects) {
      map.set(project.id, project);
    }
    return map;
  }, [state]);

  // Industry-filtered Change Orders (used for KPI strip)
  const industryOrders = useMemo(() => {
    if (!state) return [];
    const base =
      verticalFilter === 'all'
        ? state.changeOrders
        : state.changeOrders.filter((co) => {
            const proj = projectMap.get(co.project_id);
            return proj?.vertical === verticalFilter;
          });

    return [...base].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [state, verticalFilter, projectMap]);

  // Status + search filtered list for Left Pane
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return industryOrders.filter((co) => {
      if (statusFilter !== 'ALL' && co.status !== statusFilter) {
        return false;
      }
      if (q) {
        const proj = projectMap.get(co.project_id);
        const matchesCode = co.code.toLowerCase().includes(q);
        const matchesTitle = co.title.toLowerCase().includes(q);
        const matchesClient = (proj?.client_name ?? '')
          .toLowerCase()
          .includes(q);
        if (!matchesCode && !matchesTitle && !matchesClient) {
          return false;
        }
      }
      return true;
    });
  }, [industryOrders, statusFilter, searchQuery, projectMap]);

  const activeOrder = useMemo(() => {
    if (selectedId) {
      const found = filteredOrders.find((co) => co.id === selectedId);
      if (found) return found;
    }
    return filteredOrders[0] ?? null;
  }, [filteredOrders, selectedId]);

  const linkedProject = activeOrder
    ? projectMap.get(activeOrder.project_id) ?? null
    : null;

  useEffect(() => {
    if (activeOrder && selectedId !== activeOrder.id) {
      setSelectedId(activeOrder.id);
    }
  }, [activeOrder, selectedId]);

  useEffect(() => {
    setMessageDraft(activeOrder?.client_message_draft ?? '');
  }, [activeOrder?.id, activeOrder?.client_message_draft]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-72 rounded-md bg-[var(--bg-surface)] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 h-[520px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
          <div className="lg:col-span-7 h-[520px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
        </div>
      </div>
    );
  }

  const currency = state.workspace.default_currency;

  // Top 4 KPI Calculations (respecting active Industry Filter)
  const totalFlaggedScope = industryOrders.reduce(
    (sum, co) => sum + co.price_delta,
    0,
  );
  const approvedAndRecovered = industryOrders
    .filter(
      (co) => co.status === 'APPROVED' || co.status === 'BILLED_AND_LOGGED',
    )
    .reduce((sum, co) => sum + co.price_delta, 0);
  const awaitingClientSignOff = industryOrders
    .filter((co) => co.status === 'SENT_TO_CLIENT')
    .reduce((sum, co) => sum + co.price_delta, 0);

  const wonOrdersCount = industryOrders.filter(
    (co) => co.status === 'APPROVED' || co.status === 'BILLED_AND_LOGGED',
  ).length;
  const winRateDenominator = industryOrders.filter(
    (co) =>
      co.status === 'SENT_TO_CLIENT' ||
      co.status === 'APPROVED' ||
      co.status === 'DECLINED' ||
      co.status === 'BILLED_AND_LOGGED',
  ).length;
  const approvalWinRate =
    winRateDenominator > 0
      ? Math.round((wonOrdersCount / winRateDenominator) * 100)
      : 0;

  const handleSaveMessageBlur = () => {
    if (!activeOrder) return;
    if (messageDraft.trim() !== activeOrder.client_message_draft) {
      updateChangeOrder(activeOrder.id, {
        client_message_draft: messageDraft.trim(),
      });
    }
  };

  const handleCopyMessage = async () => {
    if (!activeOrder || !messageDraft.trim()) return;
    try {
      await navigator.clipboard.writeText(messageDraft.trim());
      setCopiedId(activeOrder.id);
      addToast({
        title: `Copied client message for ${activeOrder.code}`,
        variant: 'info',
      });
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      addToast({
        title: 'Clipboard access unavailable in this browser context',
        variant: 'warning',
      });
    }
  };

  const runTransition = async (
    nextStatus: ChangeOrderStatus,
    eventType: string,
    summary: string,
    extraPatch?: Partial<ChangeOrder>,
    onAfterUpdate?: () => void,
  ) => {
    if (!activeOrder) return;
    setTransitioning(true);
    try {
      const prevStatus = activeOrder.status;
      updateChangeOrder(activeOrder.id, {
        status: nextStatus,
        client_message_draft: messageDraft.trim() || activeOrder.client_message_draft,
        ...extraPatch,
      });

      if (onAfterUpdate) {
        onAfterUpdate();
      }

      await appendAuditEvent({
        workspace_id: state.workspace.id,
        project_id: activeOrder.project_id,
        source: 'INTERNAL_APP',
        actor_name: 'Elena Vance',
        actor_email: 'elena@aegisdigital.io',
        actor_role: state.workspace.active_role,
        actor_ip: '198.51.100.42',
        event_type: eventType,
        summary,
        entity_before: {
          code: activeOrder.code,
          status: prevStatus,
          price_delta: activeOrder.price_delta,
        },
        entity_after: {
          code: activeOrder.code,
          status: nextStatus,
          price_delta: activeOrder.price_delta,
          ...(extraPatch?.signed_by_name
            ? { signed_by_name: extraPatch.signed_by_name }
            : {}),
          ...(extraPatch?.signed_metadata
            ? { sow_version: extraPatch.signed_metadata.sow_version }
            : {}),
        },
      });

      addToast({
        title: `${activeOrder.code} moved to ${nextStatus.replace(/_/g, ' ')}`,
        description: `Logged ${eventType} block to the SHA-256 Audit Vault.`,
        variant: nextStatus === 'DECLINED' ? 'warning' : 'success',
      });
    } finally {
      setTransitioning(false);
    }
  };

  const handlePrepareDraft = () => {
    if (!activeOrder) return;
    void runTransition(
      'DRAFTED',
      'CO_DRAFTED',
      `Prepared formal Change Order draft ${activeOrder.code} (+${formatCurrency(
        activeOrder.price_delta,
        currency,
      )}) for ${linkedProject?.client_name ?? 'client'}.`,
    );
  };

  const handleSendToClientPortal = () => {
    if (!activeOrder) return;
    void runTransition(
      'SENT_TO_CLIENT',
      'CO_SENT_TO_CLIENT',
      `Dispatched ${activeOrder.code} (+${formatCurrency(
        activeOrder.price_delta,
        currency,
      )}, +${activeOrder.timeline_delta_days}d) to ${
        linkedProject?.client_name ?? 'client'
      } via Client Portal.`,
    );
  };

  const handleRecordManualApproval = () => {
    if (!activeOrder || !linkedProject) return;
    const signedAt = new Date().toISOString();
    const nextBaseValue = linkedProject.base_value + activeOrder.price_delta;
    const nextVersion = incrementSowVersion(linkedProject.current_version);

    void runTransition(
      'APPROVED',
      'CO_APPROVED',
      `Recorded manual approval for ${activeOrder.code} (+${formatCurrency(
        activeOrder.price_delta,
        currency,
      )}) signed by ${linkedProject.client_contact_name}. Updated ${
        linkedProject.client_name
      } SOW to ${nextVersion} (${formatCurrency(nextBaseValue, currency)}).`,
      {
        signed_at: signedAt,
        signed_by_name: linkedProject.client_contact_name,
        signed_metadata: {
          ip_address: '198.51.100.42',
          user_agent: 'ScopeShield Manual Sign-Off',
          sow_version: linkedProject.current_version,
        },
      },
      () => {
        updateProject(linkedProject.id, {
          base_value: nextBaseValue,
          current_version: nextVersion,
        });
      },
    );
  };

  const handleMarkDeclined = () => {
    if (!activeOrder) return;
    void runTransition(
      'DECLINED',
      'CO_DECLINED',
      `Marked Change Order ${activeOrder.code} (+${formatCurrency(
        activeOrder.price_delta,
        currency,
      )}) as declined for ${linkedProject?.client_name ?? 'client'}.`,
    );
  };

  const handleMarkBilledAndLogged = () => {
    if (!activeOrder) return;
    void runTransition(
      'BILLED_AND_LOGGED',
      'CO_BILLED_AND_LOGGED',
      `Finalized invoicing and logged ${activeOrder.code} (+${formatCurrency(
        activeOrder.price_delta,
        currency,
      )}) as Billed & Logged for ${linkedProject?.client_name ?? 'client'}.`,
    );
  };

  const activeStepIndex = activeOrder
    ? getLifecycleStepIndex(activeOrder.status)
    : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border-subtle)] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Change Orders Pipeline
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Convert flagged scope expansions into signed revenue with full
            clause citations and SHA-256 lifecycle telemetry.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/creep-detector')}
          style={{ backgroundColor: 'var(--brand-accent)' }}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Radar className="h-3.5 w-3.5" />
          <span>+ Scan New Request</span>
        </button>
      </div>

      {/* Top 4 KPI Cards */}
      <section
        aria-label="Change order pipeline metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Total Flagged Scope
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {formatCurrency(totalFlaggedScope, currency)}
          </div>
          <div className="mt-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span className="font-mono">{industryOrders.length}</span> Change
            Orders in scope
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Approved &amp; Recovered
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-emerald-500 tabular-nums">
            {formatCurrency(approvedAndRecovered, currency)}
          </div>
          <div className="mt-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span className="font-mono">{wonOrdersCount}</span> signed or billed
            orders
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Awaiting Client Sign-Off
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-indigo-400 tabular-nums">
            {formatCurrency(awaitingClientSignOff, currency)}
          </div>
          <div className="mt-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span className="font-mono">
              {
                industryOrders.filter((co) => co.status === 'SENT_TO_CLIENT')
                  .length
              }
            </span>{' '}
            active in Client Portal
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Approval Win Rate
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {winRateDenominator > 0 ? `${approvalWinRate}%` : '—'}
          </div>
          <div className="mt-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span className="font-mono">
              {wonOrdersCount}/{winRateDenominator}
            </span>{' '}
            of issued orders approved
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Filter change orders by lifecycle status"
          className="flex flex-wrap items-center gap-1.5"
        >
          {STATUS_FILTERS.map((item) => {
            const active = statusFilter === item.value;
            const count =
              item.value === 'ALL'
                ? industryOrders.length
                : industryOrders.filter((co) => co.status === item.value)
                    .length;

            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setStatusFilter(item.value)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--brand-accent)',
                        borderColor: 'var(--brand-accent)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-white/85' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search CO code, title, or client..."
            aria-label="Search change orders"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
          />
        </div>
      </div>

      {/* 2-Pane Master-Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Pane: Change Order List */}
        <aside className="lg:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between px-1 text-xs text-[var(--text-muted)]">
            <span>Change Orders ({filteredOrders.length})</span>
            {verticalFilter !== 'all' && (
              <span>{INDUSTRY_LABELS[verticalFilter]}</span>
            )}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-2.5">
              <FileDiff className="h-6 w-6 text-[var(--text-muted)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No matching Change Orders
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Clear active filters or scan a new client request in the AI
                Creep Detector.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  Reset Filters
                </button>
                <Link
                  to="/creep-detector"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  + Scan Request
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredOrders.map((co) => {
                const isSelected = activeOrder?.id === co.id;
                const proj = projectMap.get(co.project_id);
                const classStyle = CLASSIFICATION_STYLES[co.ai_classification];

                return (
                  <button
                    key={co.id}
                    type="button"
                    onClick={() => setSelectedId(co.id)}
                    style={
                      isSelected
                        ? { borderColor: 'var(--brand-accent)' }
                        : undefined
                    }
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/55'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                            {co.code}
                          </span>
                          <span className="text-xs text-[var(--text-muted)] truncate">
                            {proj?.client_name ?? 'Unknown Client'}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[var(--text-primary)] leading-snug line-clamp-2">
                          {co.title}
                        </div>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                          STATUS_STYLES[co.status]
                        }`}
                      >
                        {co.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]/70">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${classStyle.badgeClass}`}
                      >
                        {classStyle.label}
                      </span>

                      <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums">
                        <span className="font-semibold text-[var(--text-primary)]">
                          +{formatCurrency(co.price_delta, currency)}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          +{co.timeline_delta_days}d
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Pane: Change Order Inspector */}
        <section className="lg:col-span-7 space-y-4">
          {!activeOrder ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Select a Change Order to inspect details
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Review clause citations, client messaging, and signature proof
                here.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              {/* Inspector Header */}
              <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span className="font-mono font-bold text-[var(--text-primary)]">
                        {activeOrder.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{linkedProject?.client_name ?? 'Client'}</span>
                      {linkedProject && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{INDUSTRY_LABELS[linkedProject.vertical]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[var(--text-primary)]">
                            {linkedProject.current_version}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
                      {activeOrder.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    <div className="text-right">
                      <div className="text-lg font-bold text-[var(--text-primary)]">
                        +{formatCurrency(activeOrder.price_delta, currency)}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        +{activeOrder.timeline_delta_days} business day
                        {activeOrder.timeline_delta_days === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Visual Lifecycle Stepper */}
                <div className="pt-2">
                  {activeOrder.status === 'DECLINED' ? (
                    <div className="flex items-center gap-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span>
                        DECLINED — Client declined this Change Order. Out-of-scope
                        work remains blocked under baseline SOW.
                      </span>
                    </div>
                  ) : (
                    <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {LIFECYCLE_STEPS.map((step, index) => {
                        const completed = index < activeStepIndex;
                        const current = index === activeStepIndex;
                        return (
                          <li
                            key={step.status}
                            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium ${
                              current
                                ? 'border-[var(--brand-accent)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                                : completed
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                            }`}
                          >
                            {completed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <span
                                className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[10px] shrink-0 ${
                                  current
                                    ? 'bg-[var(--brand-accent)] text-white'
                                    : 'border border-[var(--border-subtle)] text-[var(--text-muted)]'
                                }`}
                              >
                                {index + 1}
                              </span>
                            )}
                            <span className="truncate">{step.label}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                {/* Action Bar for Real State Transitions */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {activeOrder.status === 'DETECTED' && (
                    <button
                      type="button"
                      disabled={transitioning}
                      onClick={handlePrepareDraft}
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      <span>Prepare Draft</span>
                    </button>
                  )}

                  {activeOrder.status === 'DRAFTED' && (
                    <button
                      type="button"
                      disabled={transitioning}
                      onClick={handleSendToClientPortal}
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Send to Client Portal</span>
                    </button>
                  )}

                  {activeOrder.status === 'SENT_TO_CLIENT' && (
                    <>
                      {linkedProject && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/portal/${linkedProject.portal_token}`)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Preview in Client Portal</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={transitioning || !linkedProject}
                        onClick={handleRecordManualApproval}
                        style={{ backgroundColor: 'var(--brand-accent)' }}
                        className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Record Manual Approval</span>
                      </button>
                      <button
                        type="button"
                        disabled={transitioning}
                        onClick={handleMarkDeclined}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Mark Declined</span>
                      </button>
                    </>
                  )}

                  {activeOrder.status === 'APPROVED' && (
                    <button
                      type="button"
                      disabled={transitioning}
                      onClick={handleMarkBilledAndLogged}
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>Mark Billed &amp; Logged</span>
                    </button>
                  )}

                  {activeOrder.status === 'BILLED_AND_LOGGED' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Invoiced, collected, and archived in the Compliance
                        Audit Vault.
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* Inspector Evidence Body */}
              <div className="p-5 sm:p-6 space-y-5">
                {/* Raw Client Request Quote */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Original Client Request
                    </span>
                    <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-primary)]">
                        {CHANNEL_LABELS[activeOrder.source_channel]}
                      </span>
                      <span>{formatUtcTimestamp(activeOrder.created_at)}</span>
                    </div>
                  </div>
                  <blockquote className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed italic">
                    &ldquo;{activeOrder.raw_request_text}&rdquo;
                  </blockquote>
                </div>

                {/* Cited SOW Clause & AI Reasoning */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Contract Citation &amp; Scope Analysis
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          CLASSIFICATION_STYLES[activeOrder.ai_classification]
                            .badgeClass
                        }`}
                      >
                        {activeOrder.ai_classification === 'OUT_OF_SCOPE' ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : activeOrder.ai_classification === 'GRAY_AREA' ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : (
                          <ShieldCheck className="h-3 w-3" />
                        )}
                        <span>
                          {
                            CLASSIFICATION_STYLES[activeOrder.ai_classification]
                              .label
                          }
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {activeOrder.ai_confidence}% confidence
                      </span>
                    </div>
                  </div>

                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {activeOrder.cited_clause}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-2 border-t border-[var(--border-subtle)]">
                    {activeOrder.ai_reasoning}
                  </p>
                </div>

                {/* Editable / Copyable Diplomatic Client Response Draft */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="co-inspector-message"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Diplomatic Client Response Draft
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage()}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                    >
                      {copiedId === activeOrder.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy Message</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    id="co-inspector-message"
                    rows={4}
                    value={messageDraft}
                    onChange={(e) => setMessageDraft(e.target.value)}
                    onBlur={handleSaveMessageBlur}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                  />
                </div>

                {/* Forensic Sign-Off Card (when signed_at exists) */}
                {activeOrder.signed_at && (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>Forensic Approval &amp; Sign-Off Record</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                        <Clock className="h-3 w-3" />
                        {formatUtcTimestamp(activeOrder.signed_at)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                      <div>
                        <div className="text-[10px] uppercase text-emerald-700/75 dark:text-emerald-300/75">
                          Signed By
                        </div>
                        <div className="mt-0.5 text-[var(--text-primary)] font-semibold">
                          {activeOrder.signed_by_name ?? 'Authorized Signer'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-emerald-700/75 dark:text-emerald-300/75">
                          Locked SOW Version
                        </div>
                        <div className="mt-0.5 text-[var(--text-primary)] font-semibold">
                          {activeOrder.signed_metadata?.sow_version ??
                            linkedProject?.current_version ??
                            'v1.0'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-emerald-700/75 dark:text-emerald-300/75">
                          Signer IP Address
                        </div>
                        <div className="mt-0.5 text-[var(--text-primary)]">
                          {activeOrder.signed_metadata?.ip_address ?? '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-emerald-700/75 dark:text-emerald-300/75">
                          User Agent
                        </div>
                        <div
                          className="mt-0.5 text-[var(--text-primary)] truncate"
                          title={activeOrder.signed_metadata?.user_agent ?? ''}
                        >
                          {activeOrder.signed_metadata?.user_agent ?? '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

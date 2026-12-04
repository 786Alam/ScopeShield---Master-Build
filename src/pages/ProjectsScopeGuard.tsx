import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  FileDiff,
  Lock,
  Minus,
  Plus,
  Radar,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS } from '../components/Layout';
import { NewProjectModal } from '../components/NewProjectModal';
import { SowRiskScannerModal } from '../components/SowRiskScannerModal';
import type { BillingModel, ChangeOrderStatus, ScopeItem } from '../types';

const BILLING_MODEL_LABELS: Record<BillingModel, string> = {
  fixed_milestone: 'Fixed Milestone',
  retainer_sla: 'Retainer / SLA',
  advisory_hourly: 'Advisory Hours',
};

const SCOPE_HEADINGS_BY_BILLING: Record<BillingModel, string> = {
  fixed_milestone: 'Deliverables & Revision Limits',
  retainer_sla: 'Monthly Retainer & SLA Quotas',
  advisory_hourly: 'Advisory Hours & Included Entities',
};

const CO_STATUS_STYLES: Record<ChangeOrderStatus, string> = {
  DETECTED:
    'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  DRAFTED:
    'border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-400',
  SENT_TO_CLIENT:
    'border-indigo-500/35 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
  APPROVED:
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  DECLINED:
    'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  BILLED_AND_LOGGED:
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
};

function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatUtcDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function computeScopeItemStatus(
  usedCount: number,
  limitCount: number,
): ScopeItem['status'] {
  if (limitCount <= 0) return 'active';
  if (usedCount > limitCount) return 'exceeded';
  if (usedCount / limitCount >= 0.75) return 'at_risk';
  return 'active';
}

export function ProjectsScopeGuard() {
  const {
    state,
    isLoading,
    verticalFilter,
    updateProject,
    appendAuditEvent,
    addToast,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'locked' | 'draft'>(
    'all',
  );
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isRiskModalOpen, setIsRiskModalOpen] = useState(false);
  const [isLocking, setIsLocking] = useState(false);

  // Inline draft deliverable form
  const [newDelTitle, setNewDelTitle] = useState('');
  const [newDelDesc, setNewDelDesc] = useState('');
  const [newDelUnit, setNewDelUnit] = useState('revisions');
  const [newDelLimit, setNewDelLimit] = useState('5');
  const [newDelCategory, setNewDelCategory] = useState<
    'deliverable' | 'sla_boundary'
  >('deliverable');

  // Inline draft exclusion form
  const [newExcTitle, setNewExcTitle] = useState('');
  const [newExcDesc, setNewExcDesc] = useState('');

  const selectedParam = searchParams.get('selected');

  const filteredProjects = useMemo(() => {
    if (!state) return [];
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return state.projects.filter((project) => {
      if (verticalFilter !== 'all' && project.vertical !== verticalFilter) {
        return false;
      }
      if (statusFilter !== 'all' && project.status !== statusFilter) {
        return false;
      }
      if (normalizedQuery) {
        const matchesClient = project.client_name
          .toLowerCase()
          .includes(normalizedQuery);
        const matchesTitle = project.title
          .toLowerCase()
          .includes(normalizedQuery);
        if (!matchesClient && !matchesTitle) return false;
      }
      return true;
    });
  }, [state, verticalFilter, statusFilter, searchQuery]);

  const activeProject = useMemo(() => {
    if (!state) return null;
    if (selectedParam) {
      const inFiltered = filteredProjects.find((p) => p.id === selectedParam);
      if (inFiltered) return inFiltered;
      const inAll = state.projects.find((p) => p.id === selectedParam);
      if (inAll && filteredProjects.length === 0) return inAll;
    }
    return filteredProjects[0] ?? null;
  }, [state, selectedParam, filteredProjects]);

  useEffect(() => {
    if (!activeProject) return;
    if (selectedParam !== activeProject.id) {
      setSearchParams({ selected: activeProject.id }, { replace: true });
    }
  }, [activeProject, selectedParam, setSearchParams]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-72 rounded-md bg-[var(--bg-surface)] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 h-[520px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
          <div className="lg:col-span-8 h-[520px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
        </div>
      </div>
    );
  }

  const currency = state.workspace.default_currency;
  const linkedChangeOrders = activeProject
    ? state.changeOrders.filter((co) => co.project_id === activeProject.id)
    : [];

  const deliverableItems = activeProject
    ? activeProject.scope_items.filter((item) => item.category !== 'exclusion')
    : [];
  const exclusionItems = activeProject
    ? activeProject.scope_items.filter((item) => item.category === 'exclusion')
    : [];

  const handleSelectProject = (projectId: string) => {
    setSearchParams({ selected: projectId });
  };

  const handleLockScope = async () => {
    if (!activeProject || activeProject.status !== 'draft') return;
    setIsLocking(true);
    try {
      const lockedAt = new Date().toISOString();
      const prevStatus = activeProject.status;
      const prevVersion = activeProject.current_version;

      updateProject(activeProject.id, {
        status: 'locked',
        current_version: 'v1.0',
        locked_at: lockedAt,
      });

      await appendAuditEvent({
        workspace_id: state.workspace.id,
        project_id: activeProject.id,
        source: 'INTERNAL_APP',
        actor_name: 'Elena Vance',
        actor_email: 'elena@aegisdigital.io',
        actor_role: state.workspace.active_role,
        actor_ip: '198.51.100.14',
        event_type: 'SOW_LOCKED',
        summary: `Locked ${activeProject.client_name} SOW v1.0 (${formatCurrency(
          activeProject.base_value,
          currency,
        )}, ${activeProject.scope_items.length} baseline clauses sealed).`,
        entity_before: {
          status: prevStatus,
          current_version: prevVersion,
          locked_at: null,
        },
        entity_after: {
          status: 'locked',
          current_version: 'v1.0',
          locked_at: lockedAt,
          base_value: activeProject.base_value,
          overage_rate: activeProject.overage_rate,
          overage_unit: activeProject.overage_unit,
          scope_items: activeProject.scope_items.map((item) => ({
            id: item.id,
            category: item.category,
            title: item.title,
            limit_count: item.limit_count,
            unit_label: item.unit_label,
          })),
        },
      });

      addToast({
        title: `Scope locked at v1.0 for ${activeProject.client_name}`,
        description:
          'Cryptographic SOW_LOCKED snapshot appended to the Audit Vault.',
        variant: 'success',
      });
    } finally {
      setIsLocking(false);
    }
  };

  const handleAdjustUsage = async (item: ScopeItem, delta: 1 | -1) => {
    if (!activeProject) return;
    const nextUsed = Math.max(0, item.used_count + delta);
    if (nextUsed === item.used_count) return;

    const nextStatus = computeScopeItemStatus(nextUsed, item.limit_count);
    const updatedItems = activeProject.scope_items.map((existing) =>
      existing.id === item.id
        ? { ...existing, used_count: nextUsed, status: nextStatus }
        : existing,
    );

    updateProject(activeProject.id, { scope_items: updatedItems });

    const crossedHundredPercent =
      delta > 0 && item.limit_count > 0 && nextUsed >= item.limit_count;
    const eventType = crossedHundredPercent
      ? 'BURN_THRESHOLD_EXCEEDED'
      : 'SCOPE_USAGE_LOGGED';

    await appendAuditEvent({
      workspace_id: state.workspace.id,
      project_id: activeProject.id,
      source: 'INTERNAL_APP',
      actor_name: 'Jordan Mercer',
      actor_email: 'jordan@aegisdigital.io',
      actor_role: state.workspace.active_role,
      actor_ip: '198.51.100.28',
      event_type: eventType,
      summary: `${
        delta > 0 ? 'Logged +1' : 'Adjusted -1'
      } ${item.unit_label} on "${item.title}" for ${
        activeProject.client_name
      } (${nextUsed}/${item.limit_count} ${item.unit_label}).`,
      entity_before: {
        scope_item_id: item.id,
        used_count: item.used_count,
        status: item.status,
      },
      entity_after: {
        scope_item_id: item.id,
        used_count: nextUsed,
        limit_count: item.limit_count,
        status: nextStatus,
      },
    });

    if (crossedHundredPercent) {
      addToast({
        title: `Burn limit reached on ${item.title}`,
        description: `Logged BURN_THRESHOLD_EXCEEDED (${nextUsed}/${item.limit_count} ${item.unit_label}) to Audit Vault.`,
        variant: 'warning',
      });
    } else {
      addToast({
        title: `Usage updated (${nextUsed}/${item.limit_count} ${item.unit_label})`,
        description: 'Appended SCOPE_USAGE_LOGGED block to Audit Vault.',
        variant: 'info',
      });
    }
  };

  const handleAddDraftDeliverable = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeProject || activeProject.status !== 'draft') return;
    const trimmed = newDelTitle.trim();
    if (!trimmed) return;

    const limitCount = Math.max(1, Number.parseInt(newDelLimit, 10) || 1);
    const unitLabel = newDelUnit.trim() || 'units';
    const newItem: ScopeItem = {
      id: `si_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 5)}`,
      project_id: activeProject.id,
      category: newDelCategory,
      title: trimmed,
      description:
        newDelDesc.trim() ||
        `Included ${
          newDelCategory === 'sla_boundary' ? 'SLA limit' : 'deliverable'
        } capped at ${limitCount} ${unitLabel}.`,
      unit_label: unitLabel,
      limit_count: limitCount,
      used_count: 0,
      status: 'active',
    };

    updateProject(activeProject.id, {
      scope_items: [...activeProject.scope_items, newItem],
    });
    setNewDelTitle('');
    setNewDelDesc('');
    setNewDelLimit('5');
  };

  const handleAddDraftExclusion = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeProject || activeProject.status !== 'draft') return;
    const trimmed = newExcTitle.trim();
    if (!trimmed) return;

    const newItem: ScopeItem = {
      id: `si_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 5)}`,
      project_id: activeProject.id,
      category: 'exclusion',
      title: trimmed,
      description:
        newExcDesc.trim() ||
        'Explicitly excluded from baseline scope; requires a signed Change Order.',
      unit_label: 'exclusion',
      limit_count: 0,
      used_count: 0,
      status: 'active',
    };

    updateProject(activeProject.id, {
      scope_items: [...activeProject.scope_items, newItem],
    });
    setNewExcTitle('');
    setNewExcDesc('');
  };

  const handleRemoveDraftItem = (itemId: string) => {
    if (!activeProject || activeProject.status !== 'draft') return;
    updateProject(activeProject.id, {
      scope_items: activeProject.scope_items.filter(
        (item) => item.id !== itemId,
      ),
    });
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--border-subtle)] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Scope Guard &amp; SOWs
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Define deliverables, monitor real-time quota burn, and seal
            immutable SOW baselines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 sm:flex-initial min-w-[210px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client or SOW..."
              aria-label="Search client or engagement title"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
            />
          </div>

          {/* Status Segmented Filter */}
          <div
            role="group"
            aria-label="Filter engagements by status"
            className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            {(['all', 'locked', 'draft'] as const).map((statusOption) => {
              const active = statusFilter === statusOption;
              return (
                <button
                  key={statusOption}
                  type="button"
                  onClick={() => setStatusFilter(statusOption)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {statusOption}
                </button>
              );
            })}
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            onClick={() => setIsNewModalOpen(true)}
            style={{ backgroundColor: 'var(--brand-accent)' }}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Engagement</span>
          </button>
        </div>
      </div>

      {/* 2-Pane Master-Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Pane: Engagement List */}
        <aside className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1 text-xs text-[var(--text-muted)]">
            <span>Engagements ({filteredProjects.length})</span>
            {verticalFilter !== 'all' && (
              <span>{INDUSTRY_LABELS[verticalFilter]}</span>
            )}
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center space-y-2.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No matching engagements
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Adjust your search or status filter, or create a new draft SOW.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  Clear filters
                </button>
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(true)}
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  + New Engagement
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredProjects.map((project) => {
                const isSelected = activeProject?.id === project.id;
                const isLocked = project.status === 'locked';

                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => handleSelectProject(project.id)}
                    style={
                      isSelected
                        ? { borderColor: 'var(--brand-accent)' }
                        : undefined
                    }
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/55'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {project.client_name}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                          {project.title}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                          isLocked
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {isLocked ? (
                          <>
                            <Lock className="h-2.5 w-2.5" />
                            <span>LOCKED {project.current_version}</span>
                          </>
                        ) : (
                          <span>DRAFT {project.current_version}</span>
                        )}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className="truncate">
                        {INDUSTRY_LABELS[project.vertical]}
                      </span>
                      <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                        {formatCurrency(project.base_value, currency)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Pane: Active Engagement SOW Workspace */}
        <div className="lg:col-span-8 space-y-5">
          {!activeProject ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Select an engagement to inspect its SOW baseline
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Choose any client from the left list or create a new draft
                engagement.
              </p>
            </div>
          ) : (
            <>
              {/* Engagement Header Card */}
              <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span>{INDUSTRY_LABELS[activeProject.vertical]}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {BILLING_MODEL_LABELS[activeProject.billing_model]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[var(--text-primary)]">
                        {activeProject.current_version}
                      </span>
                      {activeProject.last_risk_score !== null && (
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            activeProject.last_risk_score > 65
                              ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              : activeProject.last_risk_score >= 35
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          Risk Score: {activeProject.last_risk_score}/100
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                      {activeProject.client_name}
                    </h2>
                    <p className="text-sm text-[var(--text-muted)]">
                      {activeProject.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Stakeholder: {activeProject.client_contact_name} (
                      {activeProject.client_contact_email})
                    </p>
                  </div>

                  {/* Primary Header Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activeProject.status === 'draft' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsRiskModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
                          <span>Run AI Risk Scan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLockScope()}
                          disabled={isLocking}
                          style={{ backgroundColor: 'var(--brand-accent)' }}
                          className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap cursor-pointer"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>
                            {isLocking
                              ? 'Locking SOW...'
                              : 'Lock Scope (v1.0)'}
                          </span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsRiskModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
                          <span>Run AI Risk Scan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/portal/${activeProject.portal_token}`)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Client Portal Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/creep-detector?projectId=${encodeURIComponent(
                                activeProject.id,
                              )}`,
                            )
                          }
                          style={{ backgroundColor: 'var(--brand-accent)' }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                        >
                          <Radar className="h-3.5 w-3.5" />
                          <span>Check Request for Creep</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Contract Value & Lock Metadata Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[var(--border-subtle)]">
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Base Contract Value
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatCurrency(activeProject.base_value, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Contracted Overage Rate
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatCurrency(activeProject.overage_rate, currency)}{' '}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        / {activeProject.overage_unit}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Baseline Lock Status
                    </div>
                    <div className="mt-1 font-mono text-xs font-medium text-[var(--text-primary)]">
                      {activeProject.locked_at ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span>{formatUtcDate(activeProject.locked_at)}</span>
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          Draft — Editable until locked
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Dynamic Scope & Burn Tracker Section */}
              <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {SCOPE_HEADINGS_BY_BILLING[activeProject.billing_model]}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Every usage increment is timestamped and chained into the
                      SHA-256 Audit Vault.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    {deliverableItems.length} tracked
                  </span>
                </div>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {deliverableItems.map((item) => {
                    const ratio =
                      item.limit_count > 0
                        ? (item.used_count / item.limit_count) * 100
                        : 0;
                    const roundedPct = Math.round(ratio);
                    const barWidth = Math.min(100, Math.max(0, roundedPct));
                    const isExceeded =
                      item.status === 'exceeded' ||
                      (item.limit_count > 0 &&
                        item.used_count > item.limit_count);
                    const isAtRisk = !isExceeded && roundedPct >= 75;

                    const barClass = isExceeded
                      ? 'bg-rose-500'
                      : isAtRisk
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';

                    const statusBadgeClass = isExceeded
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                      : isAtRisk
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400';

                    const statusLabel = isExceeded
                      ? 'Exceeded'
                      : isAtRisk
                        ? 'At Risk'
                        : item.status === 'completed'
                          ? 'Completed'
                          : 'Active';

                    return (
                      <div key={item.id} className="p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[var(--text-primary)]">
                                {item.title}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${statusBadgeClass}`}
                              >
                                {(isExceeded || isAtRisk) && (
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                )}
                                {statusLabel}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                              {item.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleAdjustUsage(item, -1)}
                              disabled={item.used_count <= 0}
                              className="inline-flex h-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 transition-colors cursor-pointer"
                              aria-label={`Decrement usage for ${item.title}`}
                            >
                              <Minus className="h-3 w-3 mr-0.5" />1
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdjustUsage(item, 1)}
                              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              <span>+1 Log Usage</span>
                            </button>
                            {activeProject.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftItem(item.id)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
                                aria-label={`Delete ${item.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5 font-mono tabular-nums">
                            <span className="text-[var(--text-muted)]">
                              {item.used_count} / {item.limit_count}{' '}
                              {item.unit_label}
                            </span>
                            <span className="font-semibold text-[var(--text-primary)]">
                              {roundedPct}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${barClass}`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {deliverableItems.length === 0 && (
                    <div className="p-5 text-xs text-[var(--text-muted)]">
                      No deliverables or SLA quotas configured for this
                      engagement yet.
                    </div>
                  )}
                </div>

                {/* Inline Add Deliverable Form (Draft Only) */}
                {activeProject.status === 'draft' && (
                  <form
                    onSubmit={handleAddDraftDeliverable}
                    className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-4 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Add Deliverable or SLA Quota (Draft Mode)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        required
                        value={newDelTitle}
                        onChange={(e) => setNewDelTitle(e.target.value)}
                        placeholder="Deliverable or SLA title"
                        className="sm:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                      />
                      <select
                        value={newDelCategory}
                        onChange={(e) =>
                          setNewDelCategory(
                            e.target.value as 'deliverable' | 'sla_boundary',
                          )
                        }
                        className="sm:col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)] cursor-pointer"
                      >
                        <option value="deliverable">Deliverable</option>
                        <option value="sla_boundary">SLA Boundary</option>
                      </select>
                      <input
                        type="text"
                        value={newDelUnit}
                        onChange={(e) => setNewDelUnit(e.target.value)}
                        placeholder="Unit label"
                        className="sm:col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                      <input
                        type="number"
                        min={1}
                        value={newDelLimit}
                        onChange={(e) => setNewDelLimit(e.target.value)}
                        placeholder="Cap"
                        className="sm:col-span-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 font-mono text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newDelDesc}
                      onChange={(e) => setNewDelDesc(e.target.value)}
                      placeholder="Optional description or acceptance criteria"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                    />
                  </form>
                )}
              </section>

              {/* Explicit Exclusions ("Out of Scope" Shield) Section */}
              <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-[var(--brand-accent)] shrink-0" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Explicit Exclusions (&ldquo;Out of Scope&rdquo; Shield)
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    {exclusionItems.length} clauses
                  </span>
                </div>

                <div className="p-5 space-y-3">
                  {activeProject.status === 'locked' && (
                    <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
                      <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        Baseline SOW is cryptographically locked in the Audit
                        Vault. Any additions must be processed as a Change
                        Order.
                      </span>
                    </div>
                  )}

                  {exclusionItems.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No explicit exclusions added yet. Add out-of-scope clauses
                      before locking the SOW.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {exclusionItems.map((exc) => (
                        <li
                          key={exc.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <ShieldOff className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--text-primary)]">
                                {exc.title}
                              </div>
                              <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                                {exc.description}
                              </p>
                            </div>
                          </div>
                          {activeProject.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDraftItem(exc.id)}
                              className="text-[var(--text-muted)] hover:text-rose-500 p-1 cursor-pointer shrink-0"
                              aria-label={`Remove exclusion ${exc.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Inline Add Exclusion Form (Draft Only) */}
                {activeProject.status === 'draft' && (
                  <form
                    onSubmit={handleAddDraftExclusion}
                    className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-4 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Add Explicit Exclusion (Draft Mode)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        required
                        value={newExcTitle}
                        onChange={(e) => setNewExcTitle(e.target.value)}
                        placeholder="Exclusion title (e.g., Out-of-Scope: Custom ERP Integrations)"
                        className="sm:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                      />
                      <input
                        type="text"
                        value={newExcDesc}
                        onChange={(e) => setNewExcDesc(e.target.value)}
                        placeholder="Clarifying clause details (optional)"
                        className="sm:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </div>
                  </form>
                )}
              </section>

              {/* Linked Change Orders Strip */}
              <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2">
                    <FileDiff className="h-4 w-4 text-[var(--text-muted)]" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Linked Change Orders
                    </h3>
                  </div>
                  <Link
                    to="/change-orders"
                    className="text-xs font-medium text-[var(--brand-accent)] hover:underline whitespace-nowrap"
                  >
                    View All Change Orders →
                  </Link>
                </div>

                {linkedChangeOrders.length === 0 ? (
                  <div className="px-5 py-4 text-xs text-[var(--text-muted)]">
                    No Change Orders recorded for {activeProject.client_name}{' '}
                    yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {linkedChangeOrders.map((co) => (
                      <div
                        key={co.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-3.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono font-semibold text-[var(--text-primary)] shrink-0">
                            {co.code}
                          </span>
                          <span className="text-[var(--text-primary)] truncate">
                            {co.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                            +{formatCurrency(co.price_delta, currency)}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                              CO_STATUS_STYLES[co.status]
                            }`}
                          >
                            {co.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* New Engagement Modal */}
      <NewProjectModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onCreated={(newProjectId) => {
          setStatusFilter('all');
          setSearchQuery('');
          handleSelectProject(newProjectId);
        }}
      />

      {/* Pre-Send SOW Ambiguity Scanner Modal */}
      {activeProject && (
        <SowRiskScannerModal
          isOpen={isRiskModalOpen}
          project={activeProject}
          onClose={() => setIsRiskModalOpen(false)}
        />
      )}
    </div>
  );
}

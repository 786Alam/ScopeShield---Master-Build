import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  scanSowAmbiguity,
  type SowScanResult,
} from '../services/aiGateway';
import type { Project, ScopeItem, SowRiskFinding } from '../types';

interface SowRiskScannerModalProps {
  isOpen: boolean;
  project: Project;
  onClose: () => void;
}

const SEVERITY_BADGE: Record<SowRiskFinding['severity'], string> = {
  high: 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  medium:
    'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  low: 'border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-400',
};

function getRiskTier(score: number): {
  label: string;
  badgeClass: string;
  scoreClass: string;
} {
  if (score > 65) {
    return {
      label: 'High Dispute Risk',
      badgeClass:
        'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400',
      scoreClass: 'text-rose-500',
    };
  }
  if (score >= 35) {
    return {
      label: 'Moderate Risk',
      badgeClass:
        'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400',
      scoreClass: 'text-amber-500',
    };
  }
  return {
    label: 'Low Risk',
    badgeClass:
      'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    scoreClass: 'text-emerald-500',
  };
}

function formatProviderLabel(provider: string, model: string): string {
  if (provider === 'local_clause_engine') return 'Local Clause Engine';
  const prettyProvider =
    provider === 'gemini'
      ? 'Gemini'
      : provider === 'openai'
        ? 'OpenAI'
        : provider === 'openrouter'
          ? 'OpenRouter'
          : provider === 'claude'
            ? 'Claude'
            : provider === 'deepseek'
              ? 'DeepSeek'
              : provider;
  return `${prettyProvider} · ${model}`;
}

export function SowRiskScannerModal({
  isOpen,
  project,
  onClose,
}: SowRiskScannerModalProps) {
  const { state, updateProject, appendAuditEvent, addToast } = useApp();
  const [scanResult, setScanResult] = useState<SowScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [appliedFindings, setAppliedFindings] = useState<Set<number>>(
    new Set(),
  );
  const [addedExclusions, setAddedExclusions] = useState<Set<number>>(
    new Set(),
  );

  const projectRef = useRef(project);
  projectRef.current = project;

  const workspace = state?.workspace;

  const executeScan = useCallback(
    async (bypassCache = false) => {
      if (!workspace) return;
      const currentProject = projectRef.current;
      setScanning(true);
      try {
        const result = await scanSowAmbiguity(currentProject, workspace, {
          bypassCache,
        });
        setScanResult(result);
        setAppliedFindings(new Set());
        setAddedExclusions(new Set());

        updateProject(currentProject.id, {
          last_risk_score: result.risk_score,
        });

        await appendAuditEvent({
          workspace_id: workspace.id,
          project_id: currentProject.id,
          source: 'INTERNAL_APP',
          actor_name: 'Elena Vance',
          actor_email: 'elena@aegisdigital.io',
          actor_role: workspace.active_role,
          actor_ip: '198.51.100.14',
          event_type: 'SOW_RISK_SCANNED',
          summary: `Pre-send SOW ambiguity scan scored ${result.risk_score}/100 on ${currentProject.client_name} (${result.findings.length} flagged clauses, ${result.missing_exclusions.length} recommended exclusions).`,
          entity_before: {
            last_risk_score: currentProject.last_risk_score,
          },
          entity_after: {
            risk_score: result.risk_score,
            provider: result.meta.provider,
            model: result.meta.model,
            engine: result.meta.engine,
            finding_count: result.findings.length,
            missing_exclusions_count: result.missing_exclusions.length,
            cached: result.meta.cached,
            pii_scrubbed: result.meta.piiScrubbed,
          },
        });
      } finally {
        setScanning(false);
      }
    },
    [workspace, updateProject, appendAuditEvent],
  );

  useEffect(() => {
    if (!isOpen) return;
    void executeScan(false);
  }, [isOpen, project.id, executeScan]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !workspace) return null;

  const isDraft = project.status === 'draft';
  const tier = scanResult ? getRiskTier(scanResult.risk_score) : null;

  const handleApplyRewrite = async (finding: SowRiskFinding, index: number) => {
    if (!isDraft || appliedFindings.has(index)) return;

    const refLower = finding.clause_ref.toLowerCase();
    const matchIndex = project.scope_items.findIndex(
      (item) =>
        item.title.toLowerCase().includes(refLower) ||
        refLower.includes(item.title.toLowerCase()),
    );

    let updatedItems: ScopeItem[];
    let targetTitle: string;
    let prevDescription: string;

    if (matchIndex >= 0) {
      const target = project.scope_items[matchIndex];
      targetTitle = target.title;
      prevDescription = target.description;
      updatedItems = project.scope_items.map((item, idx) =>
        idx === matchIndex
          ? { ...item, description: finding.suggested_rewrite }
          : item,
      );
    } else {
      const firstDeliverableIdx = project.scope_items.findIndex(
        (item) => item.category !== 'exclusion',
      );
      if (firstDeliverableIdx >= 0) {
        const target = project.scope_items[firstDeliverableIdx];
        targetTitle = target.title;
        prevDescription = target.description;
        updatedItems = project.scope_items.map((item, idx) =>
          idx === firstDeliverableIdx
            ? {
                ...item,
                description: `${item.description.replace(/\.$/, '')}. Clarification (${finding.clause_ref}): ${finding.suggested_rewrite}`,
              }
            : item,
        );
      } else {
        targetTitle = finding.clause_ref;
        prevDescription = '';
        updatedItems = [
          ...project.scope_items,
          {
            id: `si_tight_${Date.now().toString(36)}`,
            project_id: project.id,
            category: 'sla_boundary',
            title: finding.clause_ref,
            description: finding.suggested_rewrite,
            unit_label: project.overage_unit,
            limit_count: 1,
            used_count: 0,
            status: 'active',
          },
        ];
      }
    }

    updateProject(project.id, { scope_items: updatedItems });
    setAppliedFindings((prev) => new Set(prev).add(index));

    await appendAuditEvent({
      workspace_id: workspace.id,
      project_id: project.id,
      source: 'INTERNAL_APP',
      actor_name: 'Elena Vance',
      actor_email: 'elena@aegisdigital.io',
      actor_role: workspace.active_role,
      actor_ip: '198.51.100.14',
      event_type: 'SOW_CLAUSE_TIGHTENED',
      summary: `Applied AI-recommended clause rewrite to "${targetTitle}" on draft SOW ${project.current_version} for ${project.client_name}.`,
      entity_before: {
        clause_ref: targetTitle,
        description: prevDescription,
      },
      entity_after: {
        clause_ref: targetTitle,
        description: finding.suggested_rewrite,
      },
    });

    addToast({
      title: 'Clause tightened in draft SOW',
      description: `Updated "${targetTitle}" and logged SOW_CLAUSE_TIGHTENED to Audit Vault.`,
      variant: 'success',
    });
  };

  const handleAddMissingExclusion = async (
    exclusion: { title: string; description: string },
    index: number,
  ) => {
    if (!isDraft || addedExclusions.has(index)) return;

    const newExclusionItem: ScopeItem = {
      id: `si_exc_${Date.now().toString(36)}_${index}`,
      project_id: project.id,
      category: 'exclusion',
      title: exclusion.title,
      description: exclusion.description,
      unit_label: 'exclusion',
      limit_count: 0,
      used_count: 0,
      status: 'active',
    };

    updateProject(project.id, {
      scope_items: [...project.scope_items, newExclusionItem],
    });
    setAddedExclusions((prev) => new Set(prev).add(index));

    await appendAuditEvent({
      workspace_id: workspace.id,
      project_id: project.id,
      source: 'INTERNAL_APP',
      actor_name: 'Elena Vance',
      actor_email: 'elena@aegisdigital.io',
      actor_role: workspace.active_role,
      actor_ip: '198.51.100.14',
      event_type: 'SOW_CLAUSE_TIGHTENED',
      summary: `Added recommended exclusion "${exclusion.title}" to draft SOW ${project.current_version} for ${project.client_name}.`,
      entity_before: null,
      entity_after: {
        category: 'exclusion',
        title: exclusion.title,
        description: exclusion.description,
      },
    });

    addToast({
      title: 'Exclusion added to draft SOW',
      description: `"${exclusion.title}" is now part of your Out-of-Scope Shield.`,
      variant: 'success',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sow-risk-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--brand-accent)] shrink-0" />
              <h2
                id="sow-risk-modal-title"
                className="text-base font-bold tracking-tight text-[var(--text-primary)] truncate"
              >
                Pre-Send SOW Ambiguity Scanner
              </h2>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
              {project.client_name} · {project.title} ({project.current_version})
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void executeScan(true)}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`}
              />
              <span>{scanning ? 'Scanning...' : 'Re-Scan'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Close scanner modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {scanning || !scanResult ? (
            <div className="space-y-4 py-4">
              <div className="h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] animate-pulse" />
              <div className="space-y-3">
                <div className="h-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] animate-pulse" />
                <div className="h-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] animate-pulse" />
              </div>
              <p className="text-center text-xs text-[var(--text-muted)]">
                Auditing deliverables, SLA boundaries, and missing industry
                exclusions...
              </p>
            </div>
          ) : (
            <>
              {/* Risk Score Banner */}
              <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
                  <div className="flex items-center gap-4">
                    <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 min-w-[96px]">
                      <span
                        className={`font-mono text-3xl font-bold tabular-nums leading-none ${tier?.scoreClass}`}
                      >
                        {scanResult.risk_score}
                      </span>
                      <span className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
                        / 100 RISK
                      </span>
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      {tier && (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${tier.badgeClass}`}
                        >
                          {scanResult.risk_score > 65 ? (
                            <ShieldAlert className="h-3.5 w-3.5" />
                          ) : scanResult.risk_score >= 35 ? (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          ) : (
                            <ShieldCheck className="h-3.5 w-3.5" />
                          )}
                          <span>{tier.label}</span>
                        </span>
                      )}
                      <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                        {scanResult.summary}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Compact AI Telemetry Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-muted)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[var(--text-primary)] font-medium">
                      {formatProviderLabel(
                        scanResult.meta.provider,
                        scanResult.meta.model,
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{scanResult.meta.latencyMs}ms</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {scanResult.meta.cached ? 'SHA-256 Cache Hit' : 'Live Scan'}
                    </span>
                    {scanResult.meta.piiScrubbed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-500">PII Scrubbed</span>
                      </>
                    )}
                  </div>
                  {scanResult.meta.fallbackReason && (
                    <span
                      className="text-amber-500 truncate max-w-xs"
                      title={scanResult.meta.fallbackReason}
                    >
                      Fallback active
                    </span>
                  )}
                </div>
              </section>

              {!isDraft && (
                <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--text-muted)]">
                  <Lock className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    This SOW is locked ({project.current_version}). Direct
                    clause rewrites and exclusion additions are disabled on
                    locked baselines—process future adjustments via Change
                    Orders.
                  </span>
                </div>
              )}

              {/* Flagged Vague Clauses */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Flagged Vague Clauses ({scanResult.findings.length})
                  </h3>
                  <span className="text-xs text-[var(--text-muted)]">
                    Ranked by dispute exposure
                  </span>
                </div>

                <div className="space-y-3">
                  {scanResult.findings.map((finding, idx) => {
                    const isApplied = appliedFindings.has(idx);
                    return (
                      <div
                        key={`${finding.clause_ref}-${idx}`}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {finding.clause_ref}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                              SEVERITY_BADGE[finding.severity]
                            }`}
                          >
                            {finding.severity} severity
                          </span>
                        </div>

                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                          {finding.issue}
                        </p>

                        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
                          <div className="text-[11px] font-medium text-[var(--text-muted)]">
                            Suggested Tightened Wording
                          </div>
                          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                            {finding.suggested_rewrite}
                          </p>
                          {isDraft && (
                            <div className="pt-1 flex justify-end">
                              <button
                                type="button"
                                disabled={isApplied}
                                onClick={() =>
                                  void handleApplyRewrite(finding, idx)
                                }
                                style={
                                  !isApplied
                                    ? { backgroundColor: 'var(--brand-accent)' }
                                    : undefined
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  isApplied
                                    ? 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-default'
                                    : 'text-white hover:opacity-90 cursor-pointer'
                                }`}
                              >
                                {isApplied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Applied ✓</span>
                                  </>
                                ) : (
                                  <span>Apply Tightened Rewrite</span>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Recommended Industry Exclusions */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Recommended Industry Exclusions (
                    {scanResult.missing_exclusions.length})
                  </h3>
                </div>

                {scanResult.missing_exclusions.length === 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
                    All major out-of-scope categories for this industry are
                    already explicitly covered in your Exclusions Shield.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {scanResult.missing_exclusions.map((exc, idx) => {
                      const isAdded = addedExclusions.has(idx);
                      return (
                        <div
                          key={`${exc.title}-${idx}`}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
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

                          {isDraft && (
                            <button
                              type="button"
                              disabled={isAdded}
                              onClick={() =>
                                void handleAddMissingExclusion(exc, idx)
                              }
                              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                isAdded
                                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-default'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--brand-accent)] cursor-pointer'
                              }`}
                            >
                              {isAdded ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Added ✓</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>Add to Exclusions</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50">
          <span className="text-[11px] text-[var(--text-muted)]">
            Every scan and rewrite is hashed into the Compliance Audit Vault.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

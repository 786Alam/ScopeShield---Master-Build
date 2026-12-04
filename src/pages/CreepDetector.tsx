import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FilePlus2,
  Radar,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS } from '../components/Layout';
import {
  detectScopeCreep,
  type CreepDetectionResult,
} from '../services/aiGateway';
import type {
  BillingModel,
  ChangeOrder,
  CreepClassification,
  IndustryVertical,
} from '../types';

const BILLING_LABELS: Record<BillingModel, string> = {
  fixed_milestone: 'Fixed Milestone',
  retainer_sla: 'Retainer / SLA',
  advisory_hourly: 'Advisory Hours',
};

const SOURCE_CHANNELS: {
  value: ChangeOrder['source_channel'];
  label: string;
}[] = [
  { value: 'email', label: 'Email' },
  { value: 'slack', label: 'Slack' },
  { value: 'ticket', label: 'Support Ticket' },
  { value: 'meeting_note', label: 'Meeting Note' },
  { value: 'whatsapp', label: 'WhatsApp' },
];

const TEST_SNIPPETS: {
  id: string;
  label: string;
  vertical: IndustryVertical;
  channel: ChangeOrder['source_channel'];
  text: string;
}[] = [
  {
    id: 'marketing',
    label: 'Marketing Creep',
    vertical: 'marketing_creative',
    channel: 'slack',
    text: 'Hey team — quick ask before Friday: can you redesign 3 net-new Black Friday landing pages in Shopify and spin up 12 extra ad creative variants for our flash sale?',
  },
  {
    id: 'dev_ai',
    label: 'Dev / AI Creep',
    vertical: 'dev_ai_automation',
    channel: 'email',
    text: 'Before we close out UAT, our operations director needs a custom bi-directional SAP ERP inventory webhook sync plus a new WhatsApp support bot branch wired into the lead pipeline.',
  },
  {
    id: 'msp_it',
    label: 'MSP / IT Creep',
    vertical: 'msp_it',
    channel: 'ticket',
    text: 'Urgent request: we are opening our new clinic branch this weekend and need an engineer on-site Saturday at midnight to handle the firewall replacement and office network migration.',
  },
  {
    id: 'accounting',
    label: 'Accounting / CFO Creep',
    vertical: 'accounting_cfo',
    channel: 'meeting_note',
    text: 'On today’s leadership call, the founder asked us to fold a newly formed 4th LLC holding entity into this month’s close and build an urgent Series A investor pitch financial model by Monday.',
  },
];

const VERDICT_META: Record<
  CreepClassification,
  {
    label: string;
    bannerClass: string;
    badgeClass: string;
  }
> = {
  OUT_OF_SCOPE: {
    label: 'OUT OF SCOPE',
    bannerClass: 'border-rose-500/35 bg-rose-500/10',
    badgeClass:
      'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400',
  },
  GRAY_AREA: {
    label: 'GRAY AREA',
    bannerClass: 'border-amber-500/35 bg-amber-500/10',
    badgeClass:
      'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400',
  },
  IN_SCOPE: {
    label: 'IN SCOPE',
    bannerClass: 'border-emerald-500/35 bg-emerald-500/10',
    badgeClass:
      'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
};

function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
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

function generateNextChangeOrderCode(existing: ChangeOrder[]): string {
  let maxNumber = 104;
  for (const co of existing) {
    const match = co.code.match(/(\d+)$/);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  return `CO-${maxNumber + 1}`;
}

export function CreepDetector() {
  const { state, isLoading, addChangeOrder, appendAuditEvent, addToast } =
    useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [sourceChannel, setSourceChannel] =
    useState<ChangeOrder['source_channel']>('slack');
  const [rawRequest, setRawRequest] = useState<string>('');
  const [exclusionsExpanded, setExclusionsExpanded] = useState<boolean>(true);

  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysis, setAnalysis] = useState<CreepDetectionResult | null>(null);

  // Editable Change Order workbench state
  const [draftTitle, setDraftTitle] = useState<string>('');
  const [draftPriceDelta, setDraftPriceDelta] = useState<string>('0');
  const [draftTimelineDays, setDraftTimelineDays] = useState<string>('0');
  const [draftClientMessage, setDraftClientMessage] = useState<string>('');

  const [copiedMessage, setCopiedMessage] = useState<boolean>(false);
  const [savingOrder, setSavingOrder] = useState<boolean>(false);
  const [createdOrderCode, setCreatedOrderCode] = useState<string | null>(null);

  const queryProjectId = searchParams.get('projectId');

  // Sync initial selected project from query param or default to first locked project
  useEffect(() => {
    if (!state || state.projects.length === 0) return;

    if (
      queryProjectId &&
      state.projects.some((p) => p.id === queryProjectId)
    ) {
      setSelectedProjectId(queryProjectId);
      return;
    }

    if (
      !selectedProjectId ||
      !state.projects.some((p) => p.id === selectedProjectId)
    ) {
      const firstLocked = state.projects.find((p) => p.status === 'locked');
      setSelectedProjectId(firstLocked?.id ?? state.projects[0].id);
    }
  }, [state, queryProjectId, selectedProjectId]);

  const activeProject = useMemo(() => {
    if (!state) return null;
    return (
      state.projects.find((p) => p.id === selectedProjectId) ??
      state.projects[0] ??
      null
    );
  }, [state, selectedProjectId]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-72 rounded-md bg-[var(--bg-surface)] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 h-[540px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
          <div className="lg:col-span-7 h-[540px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
        </div>
      </div>
    );
  }

  const currency = state.workspace.default_currency;
  const deliverablesCount = activeProject
    ? activeProject.scope_items.filter((i) => i.category !== 'exclusion').length
    : 0;
  const exclusions = activeProject
    ? activeProject.scope_items.filter((i) => i.category === 'exclusion')
    : [];

  const handleSelectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setSearchParams({ projectId }, { replace: true });
    setAnalysis(null);
    setCreatedOrderCode(null);
  };

  const handleLoadSnippet = (snippet: (typeof TEST_SNIPPETS)[number]) => {
    setRawRequest(snippet.text);
    setSourceChannel(snippet.channel);
    setAnalysis(null);
    setCreatedOrderCode(null);

    const matchingProject = state.projects.find(
      (p) => p.vertical === snippet.vertical,
    );
    if (matchingProject) {
      setSelectedProjectId(matchingProject.id);
      setSearchParams({ projectId: matchingProject.id }, { replace: true });
    }
  };

  const handleAnalyze = async () => {
    if (!activeProject || !rawRequest.trim()) return;
    setAnalyzing(true);
    setCreatedOrderCode(null);
    try {
      const result = await detectScopeCreep(
        activeProject,
        rawRequest.trim(),
        sourceChannel,
        state.workspace,
      );
      setAnalysis(result);
      setDraftTitle(result.suggested_title);
      setDraftPriceDelta(String(result.suggested_price_delta));
      setDraftTimelineDays(String(result.suggested_timeline_days));
      setDraftClientMessage(result.client_message_draft);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopyMessage = async () => {
    if (!draftClientMessage.trim()) return;
    try {
      await navigator.clipboard.writeText(draftClientMessage);
      setCopiedMessage(true);
      addToast({
        title: 'Client response copied to clipboard',
        variant: 'info',
      });
      window.setTimeout(() => setCopiedMessage(false), 2200);
    } catch {
      addToast({
        title: 'Clipboard copy unavailable in this browser context',
        variant: 'warning',
      });
    }
  };

  const handleCreateChangeOrder = async () => {
    if (!activeProject || !analysis) return;
    setSavingOrder(true);
    try {
      const code = generateNextChangeOrderCode(state.changeOrders);
      const priceDelta = Math.max(0, Number(draftPriceDelta) || 0);
      const timelineDays = Math.max(0, Number(draftTimelineDays) || 0);
      const title =
        draftTitle.trim() ||
        analysis.suggested_title ||
        `Scope Expansion — ${activeProject.client_name}`;

      const newOrder: ChangeOrder = {
        id: `co_${Date.now().toString(36)}`,
        code,
        project_id: activeProject.id,
        title,
        source_channel: sourceChannel,
        raw_request_text: rawRequest.trim(),
        ai_classification: analysis.classification,
        ai_confidence: analysis.confidence,
        cited_clause: analysis.cited_clause,
        ai_reasoning: analysis.reasoning,
        client_message_draft: draftClientMessage.trim(),
        price_delta: priceDelta,
        timeline_delta_days: timelineDays,
        status: 'DRAFTED',
        created_at: new Date().toISOString(),
        signed_at: null,
        signed_by_name: null,
        signed_metadata: null,
      };

      addChangeOrder(newOrder);

      await appendAuditEvent({
        workspace_id: state.workspace.id,
        project_id: activeProject.id,
        source: 'INTERNAL_APP',
        actor_name: 'Jordan Mercer',
        actor_email: 'jordan@aegisdigital.io',
        actor_role: state.workspace.active_role,
        actor_ip: '198.51.100.28',
        event_type: 'CREEP_DETECTED',
        summary: `Flagged ${analysis.classification} request via ${sourceChannel} on ${activeProject.client_name} and drafted ${code} (+${formatCurrency(
          priceDelta,
          currency,
        )}, +${timelineDays}d).`,
        entity_before: null,
        entity_after: {
          change_order_id: newOrder.id,
          code: newOrder.code,
          title: newOrder.title,
          classification: newOrder.ai_classification,
          confidence: newOrder.ai_confidence,
          cited_clause: newOrder.cited_clause,
          price_delta: newOrder.price_delta,
          timeline_delta_days: newOrder.timeline_delta_days,
          status: newOrder.status,
          provider: analysis.meta.provider,
          model: analysis.meta.model,
        },
      });

      setCreatedOrderCode(code);
      addToast({
        title: `Created Change Order ${code}`,
        description:
          'Saved to Change Orders pipeline and appended CREEP_DETECTED SHA-256 block.',
        variant: 'success',
      });
    } finally {
      setSavingOrder(false);
    }
  };

  const verdictStyle = analysis ? VERDICT_META[analysis.classification] : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          AI Creep Detector
        </h1>
        <p className="text-sm text-[var(--text-muted)] max-w-2xl">
          Evaluate incoming client messages against locked SOW clauses, cite
          explicit exclusions, and convert out-of-scope requests into billable
          Change Orders.
        </p>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Panel: Input & Active Contract Context */}
        <section className="lg:col-span-5 space-y-4">
          {/* Engagement Selector & Contract Shield */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div>
              <label
                htmlFor="creep-engagement-select"
                className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5"
              >
                Target Engagement &amp; SOW
              </label>
              <select
                id="creep-engagement-select"
                value={activeProject?.id ?? ''}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
              >
                {state.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.client_name} — {project.title} (
                    {project.current_version})
                  </option>
                ))}
              </select>
            </div>

            {activeProject && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Shield className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
                    Active Contract Shield
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                    {activeProject.current_version}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Industry
                    </div>
                    <div className="mt-0.5 font-medium text-[var(--text-primary)]">
                      {INDUSTRY_LABELS[activeProject.vertical]}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Billing Model
                    </div>
                    <div className="mt-0.5 font-medium text-[var(--text-primary)]">
                      {BILLING_LABELS[activeProject.billing_model]}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Overage Rate
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatCurrency(activeProject.overage_rate, currency)} /{' '}
                      {activeProject.overage_unit}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Scope Clauses
                    </div>
                    <div className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                      {deliverablesCount} deliverables · {exclusions.length}{' '}
                      exclusions
                    </div>
                  </div>
                </div>

                {/* Collapsible Exclusions Peek */}
                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setExclusionsExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <span>Explicit Exclusions ({exclusions.length})</span>
                    {exclusionsExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {exclusionsExpanded && (
                    <ul className="mt-2 space-y-1.5">
                      {exclusions.length === 0 ? (
                        <li className="text-[11px] text-[var(--text-muted)]">
                          No explicit exclusions listed on this SOW.
                        </li>
                      ) : (
                        exclusions.map((exc) => (
                          <li
                            key={exc.id}
                            className="flex items-start gap-1.5 text-[11px] text-[var(--text-muted)]"
                          >
                            <ShieldOff className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" />
                            <span>{exc.title}</span>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Incoming Request Composer */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            {/* Source Channel Selector */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Source Channel
              </span>
              <div
                role="group"
                aria-label="Select incoming request channel"
                className="flex flex-wrap gap-1.5"
              >
                {SOURCE_CHANNELS.map((ch) => {
                  const active = sourceChannel === ch.value;
                  return (
                    <button
                      key={ch.value}
                      type="button"
                      onClick={() => setSourceChannel(ch.value)}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--brand-accent)',
                              borderColor: 'var(--brand-accent)',
                            }
                          : undefined
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {ch.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4 One-Click Industry Test Snippets */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                One-Click Industry Test Snippets
              </span>
              <div className="grid grid-cols-2 gap-2">
                {TEST_SNIPPETS.map((snippet) => (
                  <button
                    key={snippet.id}
                    type="button"
                    onClick={() => handleLoadSnippet(snippet)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer truncate"
                  >
                    {snippet.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Raw Client Request Textarea */}
            <div className="space-y-1.5">
              <label
                htmlFor="raw-client-request"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Client Message / Ticket / Meeting Request
              </label>
              <textarea
                id="raw-client-request"
                rows={5}
                value={rawRequest}
                onChange={(e) => setRawRequest(e.target.value)}
                placeholder="Paste the client Slack message, email thread, support ticket, or meeting note here..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={analyzing || !rawRequest.trim() || !activeProject}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <Radar
                className={`h-4 w-4 ${analyzing ? 'animate-spin' : ''}`}
              />
              <span>
                {analyzing
                  ? 'Analyzing Against SOW Clauses...'
                  : 'Analyze Request Against SOW'}
              </span>
            </button>
          </div>
        </section>

        {/* Right Panel: AI Verdict & Change Order Workbench */}
        <section className="lg:col-span-7 space-y-4">
          {analyzing ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="h-20 rounded-xl bg-[var(--bg-canvas)] animate-pulse" />
              <div className="h-28 rounded-xl bg-[var(--bg-canvas)] animate-pulse" />
              <div className="h-56 rounded-xl bg-[var(--bg-canvas)] animate-pulse" />
              <p className="text-center text-xs text-[var(--text-muted)]">
                Cross-referencing deliverables, quota burn, and explicit
                exclusions...
              </p>
            </div>
          ) : !analysis ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                <Sparkles className="h-5 w-5 text-[var(--brand-accent)]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Ready to Evaluate Client Request
                </h2>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                  Choose a client engagement on the left, paste a message or
                  click one of the 4 industry test snippets, and run an instant
                  clause-level scope audit.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Verdict Banner */}
              <div
                className={`rounded-xl border p-5 space-y-3 ${verdictStyle?.bannerClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-bold tracking-tight ${verdictStyle?.badgeClass}`}
                    >
                      {analysis.classification === 'OUT_OF_SCOPE' ? (
                        <ShieldAlert className="h-4 w-4" />
                      ) : analysis.classification === 'GRAY_AREA' ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                      <span>{verdictStyle?.label}</span>
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                      {analysis.confidence}% confidence
                    </span>
                  </div>

                  {/* AI Telemetry Badge */}
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-primary)]">
                      {formatProviderLabel(
                        analysis.meta.provider,
                        analysis.meta.model,
                      )}
                    </span>
                    <span>·</span>
                    <span>{analysis.meta.latencyMs}ms</span>
                    {analysis.meta.piiScrubbed && (
                      <>
                        <span>·</span>
                        <span className="text-emerald-500">PII Protected</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Cited Clause & Reasoning Card */}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    Cited SOW Clause
                  </div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {analysis.cited_clause}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-1 border-t border-[var(--border-subtle)]">
                    {analysis.reasoning}
                  </p>
                </div>
              </div>

              {/* Editable Change Order & Client Response Workbench */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Change Order &amp; Client Response Workbench
                  </h2>
                  {activeProject && (
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      Est. {analysis.estimated_extra_units}{' '}
                      {activeProject.overage_unit}s @{' '}
                      {formatCurrency(activeProject.overage_rate, currency)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6">
                    <label
                      htmlFor="co-draft-title"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Change Order Title
                    </label>
                    <input
                      id="co-draft-title"
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="co-draft-price"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Price Delta ($)
                    </label>
                    <input
                      id="co-draft-price"
                      type="number"
                      min={0}
                      value={draftPriceDelta}
                      onChange={(e) => setDraftPriceDelta(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="co-draft-days"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Timeline Impact (days)
                    </label>
                    <input
                      id="co-draft-days"
                      type="number"
                      min={0}
                      value={draftTimelineDays}
                      onChange={(e) => setDraftTimelineDays(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                    />
                  </div>
                </div>

                {/* Diplomatic Client Response Draft */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="co-client-response"
                      className="text-xs font-medium text-[var(--text-muted)]"
                    >
                      Diplomatic Client Response Draft
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage()}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                    >
                      {copiedMessage ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy Response</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    id="co-client-response"
                    rows={4}
                    value={draftClientMessage}
                    onChange={(e) => setDraftClientMessage(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                  />
                </div>

                {/* Confirmation Banner or Create Action */}
                {createdOrderCode ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        Change Order{' '}
                        <strong className="font-mono">{createdOrderCode}</strong>{' '}
                        created (DRAFTED) and logged to the SHA-256 Audit Vault.
                      </span>
                    </div>
                    <Link
                      to="/change-orders"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>View in Change Orders</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      disabled={savingOrder}
                      onClick={() => void handleCreateChangeOrder()}
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                      className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                    >
                      <FilePlus2 className="h-4 w-4" />
                      <span>
                        {savingOrder
                          ? 'Logging to Vault...'
                          : 'Create Change Order & Log to Vault'}
                      </span>
                    </button>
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

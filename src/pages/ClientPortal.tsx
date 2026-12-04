import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileSignature,
  Lock,
  Shield,
  ShieldCheck,
  ShieldOff,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS } from '../components/Layout';
import type { BillingModel, ChangeOrder } from '../types';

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

function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function incrementSowVersion(version: string): string {
  const match = version.match(/^v?(\d+)\.(\d+)$/i);
  if (!match) return `${version}.1`;
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  return `v${major}.${minor + 1}`;
}

interface SignedConfirmation {
  code: string;
  title: string;
  signedBy: string;
  signedAt: string;
  blockIndex: number | null;
  eventHash: string | null;
  newVersion: string;
  newBaseValue: number;
}

export function ClientPortal() {
  const {
    state,
    isLoading,
    updateChangeOrder,
    updateProject,
    appendAuditEvent,
    addToast,
  } = useApp();
  const { token } = useParams<{ token?: string }>();
  const navigate = useNavigate();

  const [logoError, setLogoError] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Per-Change-Order e-signature form states keyed by co.id
  const [signatureNames, setSignatureNames] = useState<Record<string, string>>(
    {},
  );
  const [consentChecked, setConsentChecked] = useState<Record<string, boolean>>(
    {},
  );
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [recentConfirmations, setRecentConfirmations] = useState<
    SignedConfirmation[]
  >([]);

  useEffect(() => {
    setLogoError(false);
  }, [state?.workspace.logo_url]);

  useEffect(() => {
    setRecentConfirmations([]);
  }, [token]);

  const project = useMemo(() => {
    if (!state || state.projects.length === 0) return null;
    if (token) {
      const matched = state.projects.find((p) => p.portal_token === token);
      if (matched) return matched;
    }
    return state.projects[0];
  }, [state, token]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-32 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
        <div className="h-64 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center space-y-2">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          No active engagements available for portal preview.
        </p>
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-accent)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Return to Scope Guard</span>
        </Link>
      </div>
    );
  }

  const workspace = state.workspace;
  const accentColor = workspace.accent_color || '#6366F1';
  const currency = workspace.default_currency;
  const isAgencyPreview = workspace.active_role !== 'client';

  const pendingOrders = state.changeOrders.filter(
    (co) => co.project_id === project.id && co.status === 'SENT_TO_CLIENT',
  );

  const signedHistoryOrders = state.changeOrders
    .filter(
      (co) =>
        co.project_id === project.id &&
        (co.status === 'APPROVED' || co.status === 'BILLED_AND_LOGGED'),
    )
    .sort(
      (a, b) =>
        new Date(b.signed_at ?? b.created_at).getTime() -
        new Date(a.signed_at ?? a.created_at).getTime(),
    );

  const deliverables = project.scope_items.filter(
    (item) => item.category !== 'exclusion',
  );
  const exclusions = project.scope_items.filter(
    (item) => item.category === 'exclusion',
  );

  const handleCopyMagicLink = async () => {
    const magicUrl = `${window.location.origin}${window.location.pathname}#/portal/${project.portal_token}`;
    try {
      await navigator.clipboard.writeText(magicUrl);
      setCopiedLink(true);
      addToast({
        title: 'Client Portal link copied',
        description: `Magic link for ${project.client_name} copied to clipboard.`,
        variant: 'info',
      });
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      addToast({
        title: 'Clipboard access unavailable in this browser context',
        variant: 'warning',
      });
    }
  };

  const handleApproveAndSign = async (co: ChangeOrder) => {
    const typedName = (signatureNames[co.id] ?? '').trim();
    if (!typedName || !consentChecked[co.id]) return;

    setProcessingId(co.id);
    try {
      const signedAt = new Date().toISOString();
      const ipAddress = '203.0.113.84';
      const userAgent =
        typeof navigator !== 'undefined'
          ? navigator.userAgent.slice(0, 72)
          : 'ScopeShield Client Browser';
      const signedSowVersion = project.current_version;
      const nextBaseValue = project.base_value + co.price_delta;
      const nextVersion = incrementSowVersion(project.current_version);

      updateChangeOrder(co.id, {
        status: 'APPROVED',
        signed_at: signedAt,
        signed_by_name: typedName,
        signed_metadata: {
          ip_address: ipAddress,
          user_agent: userAgent,
          sow_version: signedSowVersion,
        },
      });

      updateProject(project.id, {
        base_value: nextBaseValue,
        current_version: nextVersion,
      });

      const auditEvent = await appendAuditEvent({
        workspace_id: workspace.id,
        project_id: project.id,
        source: 'CLIENT_PORTAL',
        actor_name: typedName,
        actor_email: project.client_contact_email,
        actor_role: 'client',
        actor_ip: ipAddress,
        event_type: 'CO_APPROVED_BY_CLIENT',
        summary: `${typedName} cryptographically e-signed Change Order ${co.code} (+${formatCurrency(
          co.price_delta,
          currency,
        )}, +${co.timeline_delta_days}d) via Client Portal. Updated ${
          project.client_name
        } SOW to ${nextVersion} (${formatCurrency(nextBaseValue, currency)}).`,
        entity_before: {
          code: co.code,
          status: co.status,
          base_value: project.base_value,
          sow_version: signedSowVersion,
        },
        entity_after: {
          code: co.code,
          status: 'APPROVED',
          signed_at: signedAt,
          signed_by_name: typedName,
          ip_address: ipAddress,
          user_agent: userAgent,
          sow_version: signedSowVersion,
          updated_sow_version: nextVersion,
          updated_base_value: nextBaseValue,
        },
      });

      setRecentConfirmations((prev) => [
        {
          code: co.code,
          title: co.title,
          signedBy: typedName,
          signedAt,
          blockIndex: auditEvent?.block_index ?? null,
          eventHash: auditEvent?.event_hash ?? null,
          newVersion: nextVersion,
          newBaseValue: nextBaseValue,
        },
        ...prev,
      ]);

      addToast({
        title: `${co.code} cryptographically signed`,
        description: `Sealed Block #${auditEvent?.block_index ?? '—'} into the SHA-256 Compliance Audit Vault.`,
        variant: 'success',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleDeclineOrder = async (co: ChangeOrder) => {
    setProcessingId(co.id);
    try {
      const actorName =
        (signatureNames[co.id] ?? '').trim() || project.client_contact_name;

      updateChangeOrder(co.id, {
        status: 'DECLINED',
      });

      await appendAuditEvent({
        workspace_id: workspace.id,
        project_id: project.id,
        source: 'CLIENT_PORTAL',
        actor_name: actorName,
        actor_email: project.client_contact_email,
        actor_role: 'client',
        actor_ip: '203.0.113.84',
        event_type: 'CO_DECLINED_BY_CLIENT',
        summary: `${actorName} declined Change Order ${co.code} (+${formatCurrency(
          co.price_delta,
          currency,
        )}) via Client Portal. Baseline SOW ${project.current_version} remains unchanged.`,
        entity_before: {
          code: co.code,
          status: co.status,
        },
        entity_after: {
          code: co.code,
          status: 'DECLINED',
          sow_version: project.current_version,
        },
      });

      addToast({
        title: `Change Order ${co.code} declined`,
        description: 'Logged CO_DECLINED_BY_CLIENT to the Audit Vault.',
        variant: 'warning',
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Slim Agency Preview Banner (hidden when role === 'client') */}
      {isAgencyPreview && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)] whitespace-nowrap">
              <Eye className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
              Agency Preview Mode
            </span>
            <select
              aria-label="Select engagement portal to preview"
              value={project.portal_token}
              onChange={(e) => navigate(`/portal/${e.target.value}`)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer max-w-xs"
            >
              {state.projects.map((p) => (
                <option key={p.id} value={p.portal_token}>
                  {p.client_name} — {p.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyMagicLink()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Copied Link</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Magic Link</span>
                </>
              )}
            </button>
            <Link
              to={`/projects?selected=${encodeURIComponent(project.id)}`}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Scope Guard</span>
            </Link>
          </div>
        </div>
      )}

      {/* White-Label Branded Portal Header */}
      <header
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
        style={{ borderTop: `4px solid ${accentColor}` }}
      >
        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              {workspace.logo_url && !logoError ? (
                <img
                  src={workspace.logo_url}
                  alt={`${workspace.agency_name} logo`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="h-12 w-12 rounded-xl border border-[var(--border-subtle)] object-contain bg-[var(--bg-canvas)] p-1.5 shrink-0"
                />
              ) : (
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl border shrink-0"
                  style={{
                    backgroundColor: `${accentColor}1A`,
                    borderColor: `${accentColor}4D`,
                    color: accentColor,
                  }}
                >
                  <Shield className="h-6 w-6" />
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {workspace.agency_name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Verified Client Agreement Portal</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  {project.client_name} — {project.title}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span>
                    Prepared for {project.client_contact_name} (
                    {project.client_contact_email})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{INDUSTRY_LABELS[project.vertical]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{BILLING_MODEL_LABELS[project.billing_model]}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>PORTAL: {project.portal_token}</span>
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                No-login encrypted verification link
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[var(--border-subtle)]">
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Active SOW Version
              </div>
              <div className="mt-1 flex items-center gap-2 font-mono text-base font-bold text-[var(--text-primary)]">
                <span>{project.current_version}</span>
                {project.status === 'locked' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                    <Lock className="h-3 w-3" />
                    Locked
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Current Total Contract Value
              </div>
              <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                {formatCurrency(project.base_value, currency)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Contracted Overage Rate
              </div>
              <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                {formatCurrency(project.overage_rate, currency)}{' '}
                <span className="text-xs font-normal text-[var(--text-muted)]">
                  / {project.overage_unit}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Newly Sealed Signature Confirmations */}
      {recentConfirmations.map((conf) => (
        <section
          key={`${conf.code}-${conf.signedAt}`}
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>
                Change Order {conf.code} Approved &amp; Cryptographically Sealed
              </span>
            </div>
            {conf.blockIndex !== null && (
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Audit Block #{conf.blockIndex}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-primary)] leading-relaxed">
            Signed by <strong>{conf.signedBy}</strong> on{' '}
            <span className="font-mono">{formatUtcTimestamp(conf.signedAt)}</span>.
            Your agreement has been updated to{' '}
            <span className="font-mono font-semibold">{conf.newVersion}</span>{' '}
            ({formatCurrency(conf.newBaseValue, currency)}).
          </p>
          {conf.eventHash && (
            <div className="rounded-lg border border-emerald-500/30 bg-[var(--bg-surface)] px-3 py-2 font-mono text-[11px] text-[var(--text-muted)] break-all">
              SHA-256 Receipt: {conf.eventHash}
            </div>
          )}
        </section>
      ))}

      {/* Pending Change Orders Awaiting Client Signature */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSignature className="h-4 w-4 text-[var(--brand-accent)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Pending Change Orders Awaiting Signature ({pendingOrders.length})
            </h2>
          </div>
        </div>

        {pendingOrders.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 flex items-center gap-3 text-xs text-[var(--text-muted)]">
            <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0" />
            <span>
              All scope modifications for {project.client_name} are up to date.
              No pending Change Orders currently require signature.
            </span>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingOrders.map((co) => {
              const typedName = signatureNames[co.id] ?? '';
              const consented = Boolean(consentChecked[co.id]);
              const canSign = typedName.trim().length >= 2 && consented;
              const isBusy = processingId === co.id;
              const projectedTotal = project.base_value + co.price_delta;

              return (
                <article
                  key={co.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  {/* Order Top Summary */}
                  <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)] space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-[var(--text-primary)]">
                            {co.code}
                          </span>
                          <span className="rounded-md border border-indigo-500/35 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            AWAITING SIGNATURE
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">
                          {co.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                        <div className="text-right">
                          <div className="text-lg font-bold text-[var(--text-primary)]">
                            +{formatCurrency(co.price_delta, currency)}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            +{co.timeline_delta_days} business day
                            {co.timeline_delta_days === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Referenced Baseline Clause ({project.current_version})
                        </div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {co.cited_clause}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Projected Contract Total After Approval
                        </div>
                        <div className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                          {formatCurrency(project.base_value, currency)} +{' '}
                          {formatCurrency(co.price_delta, currency)} ={' '}
                          {formatCurrency(projectedTotal, currency)}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
                      <div className="text-[11px] font-medium text-[var(--text-muted)]">
                        Summary from {workspace.agency_name}
                      </div>
                      <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                        {co.client_message_draft || co.ai_reasoning}
                      </p>
                    </div>
                  </div>

                  {/* Interactive E-Signature Box */}
                  <div className="p-5 sm:p-6 bg-[var(--bg-canvas)]/55 space-y-4">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Cryptographic Electronic Signature
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`sig-name-${co.id}`}
                          className="block text-xs text-[var(--text-muted)]"
                        >
                          Type Your Full Legal Name to Sign
                        </label>
                        <input
                          id={`sig-name-${co.id}`}
                          type="text"
                          value={typedName}
                          onChange={(e) =>
                            setSignatureNames((prev) => ({
                              ...prev,
                              [co.id]: e.target.value,
                            }))
                          }
                          placeholder={project.client_contact_name}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                        />
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Captures UTC timestamp, IP metadata, and SOW version
                          into an immutable SHA-256 ledger block.
                        </p>
                      </div>

                      <div className="flex flex-col justify-between rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
                        <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                          Electronic Signature Preview
                        </div>
                        <div
                          className="my-2 text-2xl sm:text-3xl italic text-[var(--text-primary)] truncate min-h-[36px]"
                          style={{
                            fontFamily:
                              'Georgia, "Times New Roman", Times, serif',
                          }}
                        >
                          {typedName.trim() || (
                            <span className="text-sm not-italic font-sans text-[var(--text-muted)]/60">
                              Your signature will appear here...
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">
                          Agreement Ref: {co.code} · SOW {project.current_version}
                        </div>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={consented}
                        onChange={(e) =>
                          setConsentChecked((prev) => ({
                            ...prev,
                            [co.id]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 h-4 w-4 rounded border-[var(--border-subtle)] accent-[var(--brand-accent)] cursor-pointer"
                      />
                      <span className="text-xs text-[var(--text-primary)] leading-relaxed">
                        I authorize this scope modification and fee adjustment
                        under our locked agreement ({project.current_version}).
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeclineOrder(co)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Decline Change Order</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canSign || isBusy}
                        onClick={() => void handleApproveAndSign(co)}
                        style={{ backgroundColor: accentColor }}
                        className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>
                          {isBusy
                            ? 'Sealing SHA-256 Block...'
                            : 'Approve & Cryptographically Sign'}
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Locked Scope & Live Utilization Section (Read-Only for Client) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Locked Scope &amp; Live Utilization
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Real-time transparency across your included deliverables and SLA
                quotas.
              </p>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {project.current_version}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {deliverables.map((item) => {
              const pct =
                item.limit_count > 0
                  ? Math.round((item.used_count / item.limit_count) * 100)
                  : 0;
              const width = Math.min(100, Math.max(0, pct));
              const isExceeded =
                item.status === 'exceeded' ||
                (item.limit_count > 0 && item.used_count > item.limit_count);
              const isAtRisk = !isExceeded && pct >= 75;
              const barColor = isExceeded
                ? 'bg-rose-500'
                : isAtRisk
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';

              return (
                <div key={item.id} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                    {(isExceeded || isAtRisk) && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase whitespace-nowrap shrink-0 ${
                          isExceeded
                            ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                        {isExceeded ? 'Exceeded' : 'At Risk'}
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between font-mono text-[11px] mb-1 tabular-nums">
                      <span className="text-[var(--text-muted)]">
                        {item.used_count} / {item.limit_count} {item.unit_label}{' '}
                        used
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Explicit Exclusions */}
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--border-subtle)]">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Explicit Exclusions (&ldquo;Out of Scope&rdquo;)
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {exclusions.length}
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-2.5">
            {exclusions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No exclusions recorded on this statement of work.
              </p>
            ) : (
              exclusions.map((exc) => (
                <div
                  key={exc.id}
                  className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <ShieldOff className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {exc.title}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                      {exc.description}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Signed Approval History Section */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Signed Approval History ({signedHistoryOrders.length})
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Verified record of approved Change Orders for {project.client_name}.
            </p>
          </div>
        </div>

        {signedHistoryOrders.length === 0 ? (
          <div className="px-5 py-5 text-xs text-[var(--text-muted)]">
            No Change Orders have been signed for this engagement yet.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {signedHistoryOrders.map((co) => (
              <div
                key={co.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                      {co.code}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                      {co.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                    <span>
                      Signed by {co.signed_by_name ?? project.client_contact_name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {co.signed_at
                        ? formatUtcTimestamp(co.signed_at)
                        : formatUtcTimestamp(co.created_at)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      SOW {co.signed_metadata?.sow_version ?? project.current_version}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                    +{formatCurrency(co.price_delta, currency)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>VERIFIED SIGNATURE</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

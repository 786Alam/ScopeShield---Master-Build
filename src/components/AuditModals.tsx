import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Webhook,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  AuditEvent,
  AuditSource,
  ChangeOrder,
  EvidencePackPreset,
  Project,
} from '../types';

/* ============================================================================
   A. IngestExternalEventModal
   ============================================================================ */

interface IngestExternalEventModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type WebhookSource = Extract<
  AuditSource,
  'WEBHOOK_N8N' | 'WEBHOOK_SLACK' | 'WEBHOOK_CRM'
>;

const WEBHOOK_SOURCES: { value: WebhookSource; label: string }[] = [
  { value: 'WEBHOOK_N8N', label: 'n8n' },
  { value: 'WEBHOOK_SLACK', label: 'Slack' },
  { value: 'WEBHOOK_CRM', label: 'GoHighLevel / CRM' },
];

const EXTERNAL_EVENT_PRESETS: {
  id: string;
  label: string;
  source: WebhookSource;
  event_type: string;
  actor_name: string;
  actor_email: string;
  actor_ip: string;
  summary: string;
  payload: Record<string, unknown>;
}[] = [
  {
    id: 'n8n_uat',
    label: 'n8n UAT Deployment',
    source: 'WEBHOOK_N8N',
    event_type: 'WEBHOOK_UAT_DEPLOYED',
    actor_name: 'n8n Production Pipeline',
    actor_email: 'webhooks@aegisdigital.io',
    actor_ip: '34.117.88.210',
    summary:
      'Production workflow bundle deployed and passed automated UAT acceptance suite.',
    payload: {
      pipeline_id: 'n8n_prod_9104',
      git_commit: 'e4a8c12f9b30',
      uat_checks_passed: 24,
      uat_checks_total: 24,
      environment: 'production',
      signoff_status: 'verified',
    },
  },
  {
    id: 'slack_approval',
    label: 'Slack Creative Approval',
    source: 'WEBHOOK_SLACK',
    event_type: 'WEBHOOK_ASSET_APPROVED',
    actor_name: 'Slack #client-approvals Bot',
    actor_email: 'slack-events@aegisdigital.io',
    actor_ip: '54.230.41.92',
    summary:
      'Client stakeholder confirmed final creative assets in Slack thread with thumbs-up approval.',
    payload: {
      channel: '#apex-creative-delivery',
      thread_ts: '1764784210.004912',
      approver_handle: '@hannah.brooks',
      asset_batch: 'Q4-Meta-Static-v4',
      approval_reaction: 'white_check_mark',
    },
  },
  {
    id: 'crm_access',
    label: 'CRM Invoice & Access Log',
    source: 'WEBHOOK_CRM',
    event_type: 'WEBHOOK_ACCESS_PROVISIONED',
    actor_name: 'GoHighLevel Billing Sync',
    actor_email: 'crm-sync@aegisdigital.io',
    actor_ip: '52.44.119.63',
    summary:
      'Logged client portal access provisioning and invoice delivery audit trail for SOC 2 & billing verification.',
    payload: {
      crm_record_id: 'ghl_inv_88241',
      ticket_ref: 'SEC-4092',
      provisioning_scope: 'client_portal_readonly',
      invoice_status: 'delivered',
      compliance_control: 'SOC2-CC6.1',
    },
  },
];

export function IngestExternalEventModal({
  isOpen,
  onClose,
}: IngestExternalEventModalProps) {
  const { state, appendAuditEvent, addToast } = useApp();

  const [projectId, setProjectId] = useState<string>('');
  const [source, setSource] = useState<WebhookSource>('WEBHOOK_N8N');
  const [eventType, setEventType] = useState<string>('WEBHOOK_UAT_DEPLOYED');
  const [actorName, setActorName] = useState<string>('n8n Production Pipeline');
  const [actorEmail, setActorEmail] = useState<string>(
    'webhooks@aegisdigital.io',
  );
  const [actorIp, setActorIp] = useState<string>('34.117.88.210');
  const [summary, setSummary] = useState<string>(
    'Production workflow bundle deployed and passed automated UAT acceptance suite.',
  );
  const [payloadText, setPayloadText] = useState<string>(
    JSON.stringify(EXTERNAL_EVENT_PRESETS[0].payload, null, 2),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !state) return null;

  const applyPreset = (preset: (typeof EXTERNAL_EVENT_PRESETS)[number]) => {
    setSource(preset.source);
    setEventType(preset.event_type);
    setActorName(preset.actor_name);
    setActorEmail(preset.actor_email);
    setActorIp(preset.actor_ip);
    setSummary(preset.summary);
    setPayloadText(JSON.stringify(preset.payload, null, 2));
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!eventType.trim() || !summary.trim()) {
      setErrorMsg('Event Type and Summary are required.');
      return;
    }

    let parsedPayload: Record<string, unknown> | null = null;
    if (payloadText.trim()) {
      try {
        const parsed: unknown = JSON.parse(payloadText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedPayload = parsed as Record<string, unknown>;
        } else {
          setErrorMsg('Event Payload must be a valid JSON object ({ ... }).');
          return;
        }
      } catch {
        setErrorMsg('Invalid JSON syntax in Event Payload.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const event = await appendAuditEvent({
        workspace_id: state.workspace.id,
        project_id: projectId || null,
        source,
        actor_name: actorName.trim() || 'External Webhook',
        actor_email: actorEmail.trim() || 'webhook@external.local',
        actor_role: 'system',
        actor_ip: actorIp.trim() || '34.117.88.210',
        event_type: eventType.trim().toUpperCase().replace(/\s+/g, '_'),
        summary: summary.trim(),
        entity_before: null,
        entity_after: parsedPayload,
      });

      if (event) {
        addToast({
          title: `Ingested Block #${event.block_index} (${event.event_type})`,
          description: `SHA-256 ${event.event_hash.slice(0, 14)}… chained into Audit Vault.`,
          variant: 'success',
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ingest-event-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Webhook className="h-4 w-4 text-[var(--brand-accent)] shrink-0" />
            <div className="min-w-0">
              <h2
                id="ingest-event-modal-title"
                className="text-base font-bold tracking-tight truncate"
              >
                Ingest External Webhook Event
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Simulate an inbound n8n, Slack, or CRM compliance record chained
                with SHA-256.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
        >
          {/* 3 One-Click Preset Buttons */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              One-Click Webhook Presets
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {EXTERNAL_EVENT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                >
                  <div className="font-semibold truncate">{preset.label}</div>
                  <div className="font-mono text-[10px] text-[var(--text-muted)] mt-0.5 truncate">
                    {preset.event_type}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
              {errorMsg}
            </div>
          )}

          {/* Target Engagement + Source Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ingest-target-engagement"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                Target Engagement
              </label>
              <select
                id="ingest-target-engagement"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
              >
                <option value="">All / Workspace-Level</option>
                {state.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.client_name} — {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Webhook Source
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WEBHOOK_SOURCES.map((item) => {
                  const active = source === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setSource(item.value)}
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
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Event Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="ingest-event-type"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1"
              >
                Event Type *
              </label>
              <input
                id="ingest-event-type"
                type="text"
                required
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="ingest-actor-name"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1"
              >
                Actor Name
              </label>
              <input
                id="ingest-actor-name"
                type="text"
                value={actorName}
                onChange={(e) => setActorName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="ingest-actor-email"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1"
              >
                Actor Email
              </label>
              <input
                id="ingest-actor-email"
                type="email"
                value={actorEmail}
                onChange={(e) => setActorEmail(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="ingest-summary"
              className="block text-xs font-medium text-[var(--text-muted)] mb-1"
            >
              Summary *
            </label>
            <input
              id="ingest-summary"
              type="text"
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="ingest-payload-json"
              className="block text-xs font-medium text-[var(--text-muted)] mb-1"
            >
              Event Payload (JSON)
            </label>
            <textarea
              id="ingest-payload-json"
              rows={6}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>
                {submitting ? 'Hashing Event...' : 'Ingest & Hash into Vault'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
   B. EvidenceBundleModal
   ============================================================================ */

interface EvidenceBundleModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_CARDS: {
  id: EvidencePackPreset;
  title: string;
  subtitle: string;
  focusLabel: string;
}[] = [
  {
    id: 'chargeback_dispute',
    title: 'Chargeback / Payment Dispute Pack',
    subtitle:
      'Locked SOW baseline, revision/SLA burn proof, and signed Change Orders formatted for Stripe & card issuer disputes.',
    focusLabel: 'Billing & Sign-Off Proof',
  },
  {
    id: 'uat_scope_signoff',
    title: 'Client UAT & Scope Sign-Off Pack',
    subtitle:
      'Milestone deliverables, SOW version progression, deployment logs, and verified client approval signatures.',
    focusLabel: 'Delivery & Acceptance Proof',
  },
  {
    id: 'external_auditor_compliance',
    title: 'External Auditor / Compliance Pack',
    subtitle:
      'Chronological multi-source app, portal, and webhook records paired with the complete SHA-256 chain integrity certificate.',
    focusLabel: 'Full Cryptographic Audit Trail',
  },
];

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***@redacted';
  const local = parts[0];
  const prefix = local.length > 0 ? local[0] : 'u';
  return `${prefix}***@${parts[1]}`;
}

function maskIp(ip: string): string {
  const ipv4 = ip.split('.');
  if (ipv4.length === 4) {
    return `${ipv4[0]}.${ipv4[1]}.***.***`;
  }
  return '***.***.***.***';
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function maskTextContacts(
  text: string,
  contactNames: string[],
  contactEmails: string[],
): string {
  let out = text;
  for (const email of contactEmails) {
    if (email && email.includes('@')) {
      out = out.replace(
        new RegExp(escapeRegExp(email), 'gi'),
        maskEmail(email),
      );
    }
  }
  for (const name of contactNames) {
    if (name && name.trim().length > 2) {
      out = out.replace(
        new RegExp(escapeRegExp(name), 'gi'),
        '[REDACTED_CONTACT]',
      );
    }
  }
  out = out.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    (match) => maskEmail(match),
  );
  return out;
}

function sanitizeJsonValue(
  val: unknown,
  contactNames: string[],
  contactEmails: string[],
): unknown {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(val)) return maskIp(val);
    return maskTextContacts(val, contactNames, contactEmails);
  }
  if (Array.isArray(val)) {
    return val.map((item) =>
      sanitizeJsonValue(item, contactNames, contactEmails),
    );
  }
  if (typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (
        (k.toLowerCase().includes('email') || k.toLowerCase().includes('mail')) &&
        typeof v === 'string'
      ) {
        copy[k] = maskEmail(v);
      } else if (k.toLowerCase().includes('ip') && typeof v === 'string') {
        copy[k] = maskIp(v);
      } else if (
        (k === 'signed_by_name' || k === 'client_contact_name') &&
        typeof v === 'string'
      ) {
        copy[k] = '[REDACTED_CONTACT]';
      } else {
        copy[k] = sanitizeJsonValue(v, contactNames, contactEmails);
      }
    }
    return copy;
  }
  return val;
}

function redactAuditEvent(
  event: AuditEvent,
  contactNames: string[],
  contactEmails: string[],
): AuditEvent {
  const isSystem = event.actor_role === 'system';
  return {
    ...event,
    actor_name: isSystem ? event.actor_name : '[REDACTED_CONTACT]',
    actor_email: maskEmail(event.actor_email),
    actor_ip: maskIp(event.actor_ip),
    summary: maskTextContacts(event.summary, contactNames, contactEmails),
    entity_before: event.entity_before
      ? (sanitizeJsonValue(
          event.entity_before,
          contactNames,
          contactEmails,
        ) as Record<string, unknown>)
      : null,
    entity_after: event.entity_after
      ? (sanitizeJsonValue(
          event.entity_after,
          contactNames,
          contactEmails,
        ) as Record<string, unknown>)
      : null,
  };
}

function redactProject(project: Project): Project {
  return {
    ...project,
    client_contact_name: '[REDACTED_CONTACT]',
    client_contact_email: maskEmail(project.client_contact_email),
  };
}

function redactChangeOrder(
  co: ChangeOrder,
  contactNames: string[],
  contactEmails: string[],
): ChangeOrder {
  return {
    ...co,
    raw_request_text: maskTextContacts(
      co.raw_request_text,
      contactNames,
      contactEmails,
    ),
    client_message_draft: maskTextContacts(
      co.client_message_draft,
      contactNames,
      contactEmails,
    ),
    signed_by_name: co.signed_by_name ? '[REDACTED_CONTACT]' : null,
    signed_metadata: co.signed_metadata
      ? {
          ...co.signed_metadata,
          ip_address: maskIp(co.signed_metadata.ip_address),
        }
      : null,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printHtmlViaIframe(htmlDocument: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentWindow?.document;
  if (!frameDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  frameDoc.open();
  frameDoc.write(htmlDocument);
  frameDoc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  cleanup();
}

export function EvidenceBundleModal({
  isOpen,
  onClose,
}: EvidenceBundleModalProps) {
  const { state, chainStatus, addToast } = useApp();

  const [preset, setPreset] =
    useState<EvidencePackPreset>('chargeback_dispute');
  const [scopeProjectId, setScopeProjectId] = useState<string>('all');
  const [redactPii, setRedactPii] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const bundleData = useMemo(() => {
    if (!state) return null;

    const selectedProjects =
      scopeProjectId === 'all'
        ? state.projects
        : state.projects.filter((p) => p.id === scopeProjectId);

    const projectIdSet = new Set(selectedProjects.map((p) => p.id));

    const selectedChangeOrders =
      scopeProjectId === 'all'
        ? state.changeOrders
        : state.changeOrders.filter((co) => projectIdSet.has(co.project_id));

    const selectedLogs =
      scopeProjectId === 'all'
        ? state.auditLogs
        : state.auditLogs.filter(
            (log) => log.project_id === scopeProjectId || log.project_id === null,
          );

    const contactNames = Array.from(
      new Set([
        ...state.projects.map((p) => p.client_contact_name),
        ...state.auditLogs
          .filter((l) => l.actor_role !== 'system')
          .map((l) => l.actor_name),
      ]),
    );
    const contactEmails = Array.from(
      new Set([
        ...state.projects.map((p) => p.client_contact_email),
        ...state.auditLogs.map((l) => l.actor_email),
      ]),
    );

    const projectsOut = redactPii
      ? selectedProjects.map(redactProject)
      : selectedProjects;
    const changeOrdersOut = redactPii
      ? selectedChangeOrders.map((co) =>
          redactChangeOrder(co, contactNames, contactEmails),
        )
      : selectedChangeOrders;
    const logsOut = redactPii
      ? selectedLogs.map((log) =>
          redactAuditEvent(log, contactNames, contactEmails),
        )
      : selectedLogs;

    const firstBlock = logsOut[0] ?? null;
    const headBlock = logsOut[logsOut.length - 1] ?? null;

    return {
      projects: projectsOut,
      changeOrders: changeOrdersOut,
      auditLogs: logsOut,
      firstBlock,
      headBlock,
    };
  }, [state, scopeProjectId, redactPii]);

  if (!isOpen || !state || !bundleData) return null;

  const activePresetMeta =
    PRESET_CARDS.find((p) => p.id === preset) ?? PRESET_CARDS[0];
  const isValidChain = chainStatus ? chainStatus.isValid : true;
  const accentColor = state.workspace.accent_color || '#6366F1';
  const generatedAtUtc = new Date().toISOString();

  const handleDownloadJson = () => {
    const payload = {
      evidence_bundle_version: '1.0',
      generated_at_utc: generatedAtUtc,
      agency_name: state.workspace.agency_name,
      preset,
      preset_title: activePresetMeta.title,
      scope:
        scopeProjectId === 'all'
          ? 'ALL_ENGAGEMENTS'
          : bundleData.projects[0]?.client_name ?? scopeProjectId,
      pii_redacted: redactPii,
      verification_certificate: {
        status: isValidChain ? 'VERIFIED' : 'COMPROMISED',
        total_ledger_blocks: chainStatus?.totalBlocks ?? state.auditLogs.length,
        exported_blocks: bundleData.auditLogs.length,
        broken_block_index: chainStatus?.brokenBlockIndex ?? null,
        verified_at_utc: chainStatus?.verifiedAt ?? generatedAtUtc,
        genesis_block_hash: bundleData.firstBlock?.event_hash ?? null,
        head_block_hash: bundleData.headBlock?.event_hash ?? null,
      },
      engagements: bundleData.projects,
      change_orders: bundleData.changeOrders,
      audit_ledger: bundleData.auditLogs,
    };

    triggerFileDownload(
      JSON.stringify(payload, null, 2),
      `scopeshield-evidence-${preset}.json`,
      'application/json;charset=utf-8',
    );
    addToast({
      title: `Downloaded scopeshield-evidence-${preset}.json`,
      description: redactPii
        ? 'PII redaction applied across contacts, emails, and IPs.'
        : 'Full unredacted cryptographic bundle exported.',
      variant: 'success',
    });
  };

  const handleDownloadCsv = () => {
    const headers = [
      'block_index',
      'created_at_utc',
      'source',
      'event_type',
      'actor_name',
      'actor_email',
      'actor_ip',
      'summary',
      'prev_hash',
      'event_hash',
    ];
    const rows = bundleData.auditLogs.map((log) =>
      [
        log.block_index,
        log.created_at_utc,
        log.source,
        log.event_type,
        log.actor_name,
        log.actor_email,
        log.actor_ip,
        log.summary,
        log.prev_hash,
        log.event_hash,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\r\n');
    triggerFileDownload(
      csv,
      'scopeshield-audit-ledger.csv',
      'text/csv;charset=utf-8',
    );
    addToast({
      title: 'Downloaded scopeshield-audit-ledger.csv',
      description: `Exported ${bundleData.auditLogs.length} hash-chained ledger rows.`,
      variant: 'success',
    });
  };

  const handlePrintPdf = () => {
    const rowsHtml = bundleData.auditLogs
      .map(
        (log) => `
      <tr>
        <td class="mono">#${log.block_index}</td>
        <td class="mono">${escapeHtml(log.created_at_utc.slice(0, 19).replace('T', ' '))}</td>
        <td class="mono">${escapeHtml(log.source)}</td>
        <td class="mono">${escapeHtml(log.event_type)}</td>
        <td>${escapeHtml(log.actor_name)}<br/><span class="muted mono">${escapeHtml(log.actor_email)} · ${escapeHtml(log.actor_ip)}</span></td>
        <td>${escapeHtml(log.summary)}</td>
        <td class="mono hash">${escapeHtml(log.event_hash.slice(0, 18))}…</td>
      </tr>`,
      )
      .join('');

    const coHtml = bundleData.changeOrders
      .map(
        (co) => `
      <tr>
        <td class="mono">${escapeHtml(co.code)}</td>
        <td>${escapeHtml(co.title)}</td>
        <td class="mono">${escapeHtml(co.status)}</td>
        <td class="mono">+$${co.price_delta.toLocaleString()}</td>
        <td>${escapeHtml(co.signed_by_name ?? 'Pending')}</td>
      </tr>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(state.workspace.agency_name)} — ${escapeHtml(activePresetMeta.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0F172A; margin: 28px; font-size: 12px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${escapeHtml(accentColor)}; padding-bottom: 14px; margin-bottom: 18px; }
    .brand { font-size: 18px; font-weight: 700; color: #0F172A; }
    .subtitle { color: #475569; margin-top: 4px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-family: monospace; font-weight: 700; font-size: 11px; border: 1px solid ${isValidChain ? '#10B981' : '#EF4444'}; color: ${isValidChain ? '#047857' : '#B91C1C'}; background: ${isValidChain ? '#ECFDF5' : '#FEF2F2'}; }
    .cert-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; padding: 12px; border: 1px solid #CBD5E1; border-radius: 8px; background: #F8FAFC; margin-bottom: 18px; }
    .label { font-size: 10px; text-transform: uppercase; color: #64748B; letter-spacing: 0.04em; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
    .muted { color: #64748B; font-size: 10px; }
    .hash { word-break: break-all; }
    h2 { font-size: 14px; margin: 18px 0 8px; color: #0F172A; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #F1F5F9; font-size: 11px; font-weight: 600; }
    @media print { body { margin: 14px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(state.workspace.agency_name)}</div>
      <div class="subtitle">${escapeHtml(activePresetMeta.title)} · Generated ${escapeHtml(generatedAtUtc)}</div>
    </div>
    <div class="badge">${isValidChain ? 'SHA-256 CHAIN VERIFIED' : 'CHAIN COMPROMISED'}</div>
  </div>
  <div class="cert-grid">
    <div><div class="label">Export Scope</div><div>${escapeHtml(scopeProjectId === 'all' ? 'All Engagements' : bundleData.projects[0]?.client_name ?? scopeProjectId)}</div></div>
    <div><div class="label">PII Protection</div><div class="mono">${redactPii ? 'REDACTED FOR EXTERNAL SHARING' : 'UNREDACTED INTERNAL COPY'}</div></div>
    <div><div class="label">Block Coverage</div><div class="mono">${bundleData.auditLogs.length} blocks (#${bundleData.firstBlock?.block_index ?? 0}–#${bundleData.headBlock?.block_index ?? 0})</div></div>
    <div style="grid-column: span 3;"><div class="label">Head Block SHA-256 Digest</div><div class="mono hash">${escapeHtml(bundleData.headBlock?.event_hash ?? 'N/A')}</div></div>
  </div>
  <h2>Change Orders Summary (${bundleData.changeOrders.length})</h2>
  <table>
    <thead><tr><th>Code</th><th>Title</th><th>Status</th><th>Delta</th><th>Signed By</th></tr></thead>
    <tbody>${coHtml || '<tr><td colspan="5">No Change Orders in selected scope.</td></tr>'}</tbody>
  </table>
  <h2>Tamper-Evident SHA-256 Audit Ledger (${bundleData.auditLogs.length} Blocks)</h2>
  <table>
    <thead><tr><th>Block</th><th>UTC Timestamp</th><th>Source</th><th>Event Type</th><th>Actor</th><th>Summary</th><th>SHA-256</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;

    printHtmlViaIframe(html);
    addToast({
      title: 'Print / Save PDF dialog opened',
      description: `Prepared ${activePresetMeta.title} for ${state.workspace.agency_name}.`,
      variant: 'info',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-bundle-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-4 w-4 text-[var(--brand-accent)] shrink-0" />
            <div className="min-w-0">
              <h2
                id="evidence-bundle-modal-title"
                className="text-base font-bold tracking-tight truncate"
              >
                Export Dispute &amp; Compliance Evidence Pack
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Generate white-labeled cryptographic bundles for payment
                disputes, UAT sign-offs, or external audits.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close export modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* 3 Output Preset Cards */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              1. Select Evidence Pack Preset
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {PRESET_CARDS.map((card) => {
                const selected = preset === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setPreset(card.id)}
                    style={
                      selected
                        ? { borderColor: 'var(--brand-accent)' }
                        : undefined
                    }
                    className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-1.5 ${
                      selected
                        ? 'bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {card.title}
                      </span>
                      {selected && (
                        <CheckCircle2 className="h-4 w-4 text-[var(--brand-accent)] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {card.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope Filter & PII Redaction Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="evidence-scope-select"
                className="block text-xs font-semibold text-[var(--text-primary)] mb-1.5"
              >
                2. Engagement Scope
              </label>
              <select
                id="evidence-scope-select"
                value={scopeProjectId}
                onChange={(e) => setScopeProjectId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
              >
                <option value="all">
                  All Engagements ({state.projects.length} projects)
                </option>
                {state.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.client_name} — {p.title} ({p.current_version})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-end">
              <button
                type="button"
                role="switch"
                aria-checked={redactPii}
                onClick={() => setRedactPii((prev) => !prev)}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-left transition-colors cursor-pointer ${
                  redactPii
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <EyeOff
                    className={`h-4 w-4 shrink-0 ${
                      redactPii
                        ? 'text-emerald-500'
                        : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Redact PII for External Sharing
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      Masks emails, IPs &amp; personal names; keeps SHA-256
                      hashes intact
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors shrink-0 ${
                    redactPii ? 'bg-emerald-500' : 'bg-[var(--border-subtle)]'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white transition-transform ${
                      redactPii ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>

          {/* Live White-Label Certificate Preview */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border-subtle)]"
              style={{
                borderTop: `3px solid ${accentColor}`,
              }}
            >
              <div>
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {state.workspace.agency_name}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {activePresetMeta.title} · {activePresetMeta.focusLabel}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold ${
                  isValidChain
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400'
                }`}
              >
                {isValidChain ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                <span>
                  CERTIFICATE: {isValidChain ? 'VERIFIED' : 'COMPROMISED'}
                </span>
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[10px] text-[var(--text-muted)]">
                    BLOCK RANGE
                  </div>
                  <div className="mt-1 font-semibold text-[var(--text-primary)] tabular-nums">
                    #{bundleData.firstBlock?.block_index ?? 0} → #
                    {bundleData.headBlock?.block_index ?? 0} (
                    {bundleData.auditLogs.length} rows)
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[10px] text-[var(--text-muted)]">
                    GENESIS / FIRST HASH
                  </div>
                  <div
                    className="mt-1 text-[var(--text-primary)] truncate"
                    title={bundleData.firstBlock?.event_hash ?? ''}
                  >
                    {bundleData.firstBlock?.event_hash.slice(0, 22) ?? '—'}…
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[10px] text-[var(--text-muted)]">
                    HEAD BLOCK HASH
                  </div>
                  <div
                    className="mt-1 text-[var(--text-primary)] truncate"
                    title={bundleData.headBlock?.event_hash ?? ''}
                  >
                    {bundleData.headBlock?.event_hash.slice(0, 22) ?? '—'}…
                  </div>
                </div>
              </div>

              {/* Sample Preview Table (Live Redaction Check) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>
                    Live Export Sample ({redactPii ? 'PII Redacted' : 'Unredacted'})
                  </span>
                  <span className="font-mono">
                    {bundleData.projects.length} engagement(s) ·{' '}
                    {bundleData.changeOrders.length} change order(s)
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Block</th>
                        <th className="px-3 py-2 font-medium">Event</th>
                        <th className="px-3 py-2 font-medium">Actor / IP</th>
                        <th className="px-3 py-2 font-medium">SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]/40">
                      {bundleData.auditLogs.slice(-4).reverse().map((log) => (
                        <tr key={log.id}>
                          <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                            #{log.block_index}
                          </td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">
                            {log.event_type}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-[var(--text-primary)]">
                              {log.actor_name}
                            </div>
                            <div className="font-mono text-[10px] text-[var(--text-muted)]">
                              {log.actor_email} · {log.actor_ip}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-[var(--text-muted)] whitespace-nowrap">
                            {log.event_hash.slice(0, 14)}…
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer Export Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50">
          <span className="text-[11px] text-[var(--text-muted)]">
            All exports include full cryptographic SHA-256 hash links.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer whitespace-nowrap"
            >
              <FileJson className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
              <span>Download JSON Bundle</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
              <span>Download CSV Ledger</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save Executive PDF</span>
              <Download className="h-3 w-3 opacity-80" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

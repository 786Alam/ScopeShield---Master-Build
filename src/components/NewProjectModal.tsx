import React, { useEffect, useState } from 'react';
import { Plus, ShieldOff, Sparkles, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INDUSTRY_LABELS } from './Layout';
import type {
  BillingModel,
  IndustryVertical,
  Project,
  ScopeItem,
  ScopeTemplate,
} from '../types';

interface DraftDeliverable {
  tempId: string;
  category: 'deliverable' | 'sla_boundary';
  title: string;
  description: string;
  unit_label: string;
  limit_count: number;
}

interface DraftExclusion {
  tempId: string;
  title: string;
  description: string;
}

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (projectId: string) => void;
}

const BILLING_OPTIONS: { value: BillingModel; label: string }[] = [
  { value: 'fixed_milestone', label: 'Fixed Milestone' },
  { value: 'retainer_sla', label: 'Retainer / SLA' },
  { value: 'advisory_hourly', label: 'Advisory Hours' },
];

function createTempId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 7)}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}

export function NewProjectModal({
  isOpen,
  onClose,
  onCreated,
}: NewProjectModalProps) {
  const { state, addProject, appendAuditEvent, addToast } = useApp();

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    null,
  );
  const [clientName, setClientName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [title, setTitle] = useState('');
  const [vertical, setVertical] =
    useState<IndustryVertical>('marketing_creative');
  const [billingModel, setBillingModel] =
    useState<BillingModel>('retainer_sla');
  const [baseValue, setBaseValue] = useState('7500');
  const [overageRate, setOverageRate] = useState('175');
  const [overageUnit, setOverageUnit] = useState('hour');

  const [deliverables, setDeliverables] = useState<DraftDeliverable[]>([
    {
      tempId: createTempId('del'),
      category: 'deliverable',
      title: 'Primary Monthly Deliverables',
      description: 'Core scoped deliverables covered under this statement of work.',
      unit_label: 'revisions',
      limit_count: 4,
    },
  ]);

  const [exclusions, setExclusions] = useState<DraftExclusion[]>([
    {
      tempId: createTempId('exc'),
      title: 'Out-of-Scope: Net-New Custom Integrations or Third-Party Migrations',
      description:
        'Work not itemized in the deliverable schedule requires a signed Change Order.',
    },
  ]);

  // Mini-list inline add fields
  const [newDelTitle, setNewDelTitle] = useState('');
  const [newDelUnit, setNewDelUnit] = useState('hours');
  const [newDelLimit, setNewDelLimit] = useState('5');
  const [newDelCategory, setNewDelCategory] = useState<
    'deliverable' | 'sla_boundary'
  >('deliverable');

  const [newExcTitle, setNewExcTitle] = useState('');
  const [newExcDesc, setNewExcDesc] = useState('');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !state) return null;

  const applyTemplate = (template: ScopeTemplate) => {
    setSelectedTemplateId(template.id);
    setVertical(template.vertical);
    setBillingModel(template.billing_model);
    setOverageRate(String(template.default_overage_rate));
    setOverageUnit(template.default_overage_unit);
    if (!title.trim()) {
      setTitle(template.name);
    }

    const templateDeliverables: DraftDeliverable[] = template.items
      .filter((item) => item.category !== 'exclusion')
      .map((item) => ({
        tempId: createTempId('del'),
        category:
          item.category === 'sla_boundary' ? 'sla_boundary' : 'deliverable',
        title: item.title,
        description: item.description,
        unit_label: item.unit_label,
        limit_count: item.limit_count,
      }));

    const templateExclusions: DraftExclusion[] = template.items
      .filter((item) => item.category === 'exclusion')
      .map((item) => ({
        tempId: createTempId('exc'),
        title: item.title,
        description: item.description,
      }));

    setDeliverables(templateDeliverables);
    setExclusions(templateExclusions);
  };

  const handleAddDeliverable = () => {
    const trimmed = newDelTitle.trim();
    if (!trimmed) return;
    const parsedLimit = Math.max(1, Number.parseInt(newDelLimit, 10) || 1);
    setDeliverables((prev) => [
      ...prev,
      {
        tempId: createTempId('del'),
        category: newDelCategory,
        title: trimmed,
        description: `Scoped ${
          newDelCategory === 'sla_boundary' ? 'SLA limit' : 'deliverable'
        } capped at ${parsedLimit} ${newDelUnit.trim() || 'units'}.`,
        unit_label: newDelUnit.trim() || 'units',
        limit_count: parsedLimit,
      },
    ]);
    setNewDelTitle('');
    setNewDelLimit('5');
  };

  const handleAddExclusion = () => {
    const trimmed = newExcTitle.trim();
    if (!trimmed) return;
    setExclusions((prev) => [
      ...prev,
      {
        tempId: createTempId('exc'),
        title: trimmed,
        description:
          newExcDesc.trim() ||
          'Explicitly excluded from baseline SOW; requires an approved Change Order.',
      },
    ]);
    setNewExcTitle('');
    setNewExcDesc('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!clientName.trim() || !title.trim()) {
      setErrorMessage(
        'Please enter both Client Company Name and Engagement Title.',
      );
      return;
    }

    const numericBaseValue = Number(baseValue);
    const numericOverageRate = Number(overageRate);
    if (Number.isNaN(numericBaseValue) || numericBaseValue <= 0) {
      setErrorMessage('Base Contract Value must be a positive number.');
      return;
    }

    setSubmitting(true);
    try {
      const slug = slugify(clientName) || 'client';
      const uniqueSuffix = Date.now().toString(36).slice(-5);
      const projectId = `proj_${slug}_${uniqueSuffix}`;
      const portalToken = `${slug}-${uniqueSuffix}-portal`;

      const scopeItems: ScopeItem[] = [
        ...deliverables.map((item, index) => ({
          id: `si_${uniqueSuffix}_d${index + 1}`,
          project_id: projectId,
          category: item.category,
          title: item.title,
          description: item.description,
          unit_label: item.unit_label,
          limit_count: item.limit_count,
          used_count: 0,
          status: 'active' as const,
        })),
        ...exclusions.map((item, index) => ({
          id: `si_${uniqueSuffix}_e${index + 1}`,
          project_id: projectId,
          category: 'exclusion' as const,
          title: item.title,
          description: item.description,
          unit_label: 'exclusion',
          limit_count: 0,
          used_count: 0,
          status: 'active' as const,
        })),
      ];

      const newProject: Project = {
        id: projectId,
        workspace_id: state.workspace.id,
        client_name: clientName.trim(),
        client_contact_name: contactName.trim() || 'Primary Stakeholder',
        client_contact_email:
          contactEmail.trim() || `contact@${slug}.example.com`,
        title: title.trim(),
        vertical,
        billing_model: billingModel,
        status: 'draft',
        base_value: numericBaseValue,
        overage_rate:
          Number.isNaN(numericOverageRate) || numericOverageRate < 0
            ? 0
            : numericOverageRate,
        overage_unit: overageUnit.trim() || 'hour',
        current_version: 'v0.9',
        locked_at: null,
        portal_token: portalToken,
        last_risk_score: null,
        scope_items: scopeItems,
      };

      addProject(newProject);
      await appendAuditEvent({
        workspace_id: state.workspace.id,
        project_id: newProject.id,
        source: 'INTERNAL_APP',
        actor_name: 'Elena Vance',
        actor_email: 'elena@aegisdigital.io',
        actor_role: state.workspace.active_role,
        actor_ip: '198.51.100.14',
        event_type: 'PROJECT_CREATED',
        summary: `Created draft SOW v0.9 for ${newProject.client_name} — ${newProject.title} ($${newProject.base_value.toLocaleString()}, ${scopeItems.length} scope items).`,
        entity_before: null,
        entity_after: {
          project_id: newProject.id,
          client_name: newProject.client_name,
          title: newProject.title,
          vertical: newProject.vertical,
          billing_model: newProject.billing_model,
          base_value: newProject.base_value,
          current_version: newProject.current_version,
          scope_item_count: scopeItems.length,
        },
      });

      addToast({
        title: `Created draft engagement for ${newProject.client_name}`,
        description: 'Appended PROJECT_CREATED block to the SHA-256 Audit Vault.',
        variant: 'success',
      });

      onCreated(newProject.id);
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
      aria-labelledby="new-engagement-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2
              id="new-engagement-modal-title"
              className="text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              New Engagement &amp; SOW Baseline
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Start from an industry template or define custom deliverables,
              SLAs, and explicit exclusions.
            </p>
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

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-6"
        >
          {/* Quick-Start Industry Templates Bar */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
                Quick-Start Industry Templates
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Click a preset to auto-populate scope &amp; exclusions
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {state.templates.map((tpl) => {
                const isSelected = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    style={
                      isSelected
                        ? { borderColor: 'var(--brand-accent)' }
                        : undefined
                    }
                    className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/60'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {tpl.name}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>{INDUSTRY_LABELS[tpl.vertical]}</span>
                      <span className="font-mono tabular-nums">
                        ${tpl.default_overage_rate}/{tpl.default_overage_unit}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
              {errorMessage}
            </div>
          )}

          {/* Client & Contract Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Engagement Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Q1 Paid Social Creative Retainer"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Client Company Name *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Northstar Robotics"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Primary Contact Name
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g., Maya Patel"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Contact Email
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="e.g., maya@northstarrobotics.io"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Industry
              </label>
              <select
                value={vertical}
                onChange={(e) =>
                  setVertical(e.target.value as IndustryVertical)
                }
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
              >
                {(Object.keys(INDUSTRY_LABELS) as IndustryVertical[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {INDUSTRY_LABELS[key]}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                Billing Model
              </label>
              <select
                value={billingModel}
                onChange={(e) =>
                  setBillingModel(e.target.value as BillingModel)
                }
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
              >
                {BILLING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:col-span-2">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                  Base Contract Value ($)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={baseValue}
                  onChange={(e) => setBaseValue(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                  Overage Rate ($)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={overageRate}
                  onChange={(e) => setOverageRate(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
                  Overage Unit
                </label>
                <input
                  type="text"
                  required
                  value={overageUnit}
                  onChange={(e) => setOverageUnit(e.target.value)}
                  placeholder="hour / extra revision"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                />
              </div>
            </div>
          </div>

          {/* Starter Deliverables / SLA Limits */}
          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Included Deliverables &amp; SLA Limits ({deliverables.length})
              </h3>
            </div>

            <div className="space-y-2">
              {deliverables.map((item) => (
                <div
                  key={item.tempId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)] mt-0.5">
                      Limit: {item.limit_count} {item.unit_label} ·{' '}
                      {item.category === 'sla_boundary'
                        ? 'SLA Boundary'
                        : 'Deliverable'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDeliverables((prev) =>
                        prev.filter((d) => d.tempId !== item.tempId),
                      )
                    }
                    className="text-[var(--text-muted)] hover:text-rose-500 p-1 cursor-pointer shrink-0"
                    aria-label={`Remove ${item.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newDelTitle}
                onChange={(e) => setNewDelTitle(e.target.value)}
                placeholder="Deliverable or SLA title"
                className="sm:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
              <select
                value={newDelCategory}
                onChange={(e) =>
                  setNewDelCategory(
                    e.target.value as 'deliverable' | 'sla_boundary',
                  )
                }
                className="sm:col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none cursor-pointer"
              >
                <option value="deliverable">Deliverable</option>
                <option value="sla_boundary">SLA Limit</option>
              </select>
              <input
                type="text"
                value={newDelUnit}
                onChange={(e) => setNewDelUnit(e.target.value)}
                placeholder="unit (e.g. tickets)"
                className="sm:col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              />
              <input
                type="number"
                min={1}
                value={newDelLimit}
                onChange={(e) => setNewDelLimit(e.target.value)}
                placeholder="Cap"
                className="sm:col-span-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddDeliverable}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--brand-accent)] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Explicit Exclusions ("Out of Scope") */}
          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Explicit Exclusions (&ldquo;Out of Scope&rdquo; Shield) (
              {exclusions.length})
            </h3>

            <div className="space-y-2">
              {exclusions.map((exc) => (
                <div
                  key={exc.tempId}
                  className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <ShieldOff className="h-3.5 w-3.5 text-rose-500 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)]">
                        {exc.title}
                      </div>
                      {exc.description && (
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {exc.description}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setExclusions((prev) =>
                        prev.filter((item) => item.tempId !== exc.tempId),
                      )
                    }
                    className="text-[var(--text-muted)] hover:text-rose-500 p-1 cursor-pointer shrink-0"
                    aria-label={`Remove exclusion ${exc.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newExcTitle}
                onChange={(e) => setNewExcTitle(e.target.value)}
                placeholder="Explicit exclusion clause title"
                className="sm:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
              <input
                type="text"
                value={newExcDesc}
                onChange={(e) => setNewExcDesc(e.target.value)}
                placeholder="Boundary details (optional)"
                className="sm:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddExclusion}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--brand-accent)] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
            >
              {submitting ? 'Creating Draft SOW...' : 'Create Draft Engagement'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

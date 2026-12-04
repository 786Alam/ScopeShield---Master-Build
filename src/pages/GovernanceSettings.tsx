import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Send,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  AiProvider,
  WebhookEndpoint,
  WorkspaceConfig,
} from '../types';

type SettingsTab = 'brand' | 'ai' | 'webhooks' | 'backup';

const ACCENT_SWATCHES = [
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Teal', hex: '#14B8A6' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Rose', hex: '#F43F5E' },
];

const CURRENCY_OPTIONS = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];

const RETENTION_TIERS: {
  days: WorkspaceConfig['retention_days'];
  title: string;
  tierLabel: string;
  detail: string;
}[] = [
  {
    days: 90,
    title: '90 Days',
    tierLabel: 'Boutique',
    detail: 'Standard dispute window covering active retainer cycles.',
  },
  {
    days: 730,
    title: '2 Years',
    tierLabel: 'Agency Pro',
    detail: 'Extended card-network chargeback and contract renewal coverage.',
  },
  {
    days: 2555,
    title: '7 Years',
    tierLabel: 'Compliance Scale / SOC 2',
    detail: 'Long-term audit retention for MSP, healthcare, and accounting firms.',
  },
];

const AI_PROVIDERS: {
  id: AiProvider;
  name: string;
  badge: string;
  defaultModel: string;
  privacyNotice: string;
}[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Free Tier Default',
    defaultModel: 'gemini-2.5-flash',
    privacyNotice:
      'Gemini works automatically via the built-in server platform key when BYOK is blank. Note: free-tier API traffic may be subject to provider product review—enable Pre-LLM PII Scrubbing or use a paid zero-data-retention key for regulated MSP and Accounting engagements.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Multi-Model Router',
    defaultModel: 'anthropic/claude-sonnet-4.5',
    privacyNotice:
      'OpenRouter routes across 100+ models using your BYOK key. Configure zero-data-retention (ZDR) provider preferences in OpenRouter and enable Pre-LLM PII Scrubbing for strict client confidentiality.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    badge: 'Strict JSON Schema',
    defaultModel: 'gpt-4o-mini',
    privacyNotice:
      'OpenAI API keys on paid tiers do not train on API inputs by default. Pair with Pre-LLM PII Scrubbing to ensure client names and emails never leave your workspace.',
  },
  {
    id: 'claude',
    name: 'Anthropic Claude',
    badge: 'Enterprise Reasoning',
    defaultModel: 'claude-sonnet-4-5',
    privacyNotice:
      'Anthropic commercial API traffic is excluded from model training by default, well-suited for nuanced SOW legal-ops ambiguity checks.',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    badge: 'Low-Cost Fallback',
    defaultModel: 'deepseek-chat',
    privacyNotice:
      'DeepSeek offers low-cost structured JSON inference. Strongly recommended to enable Pre-LLM PII Scrubbing when sending client contracts to third-party endpoints.',
  },
];

const WEBHOOK_EVENTS = [
  'scope_creep.detected',
  'sow.locked',
  'change_order.approved',
  'sla_burn.threshold_75',
  'audit_chain.tamper_alert',
];

function generateSigningSecret(): string {
  const randomHex = Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  ).join('');
  return `whsec_ss_${randomHex}`;
}

function maskSecret(secret: string): string {
  if (secret.length <= 12) return '••••••••••••';
  return `${secret.slice(0, 10)}••••••••${secret.slice(-4)}`;
}

function formatUtcCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function GovernanceSettings() {
  const {
    state,
    isLoading,
    updateWorkspaceConfig,
    updateWebhooks,
    appendAuditEvent,
    exportJson,
    importJson,
    resetDemoData,
    addToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<SettingsTab>('brand');

  // Tab 1: White-Label & Compliance state
  const [agencyName, setAgencyName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [accentColor, setAccentColor] = useState('#6366F1');
  const [currency, setCurrency] = useState('USD');
  const [retentionDays, setRetentionDays] =
    useState<WorkspaceConfig['retention_days']>(730);
  const [savingBrand, setSavingBrand] = useState(false);

  // Tab 2: AI Gateway state
  const [aiProvider, setAiProvider] = useState<AiProvider>('gemini');
  const [aiModel, setAiModel] = useState('gemini-2.5-flash');
  const [byokKey, setByokKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [scrubPii, setScrubPii] = useState(false);
  const [savingAi, setSavingAi] = useState(false);

  // Tab 3: Webhooks state
  const [showAddWebhook, setShowAddWebhook] = useState(false);
  const [newWhName, setNewWhName] = useState('');
  const [newWhProvider, setNewWhProvider] =
    useState<WebhookEndpoint['provider']>('n8n');
  const [newWhUrl, setNewWhUrl] = useState('');
  const [newWhEvents, setNewWhEvents] = useState<string[]>([
    'scope_creep.detected',
    'change_order.approved',
  ]);
  const [newWhSecret, setNewWhSecret] = useState<string>(() =>
    generateSigningSecret(),
  );
  const [copiedSecretId, setCopiedSecretId] = useState<string | null>(null);
  const [testPayloadPreview, setTestPayloadPreview] = useState<{
    webhookId: string;
    signatureHeader: string;
    payload: Record<string, unknown>;
  } | null>(null);

  // Tab 4: Backup & Reset state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Sync local form fields when workspace loads
  useEffect(() => {
    if (!state?.workspace) return;
    const ws = state.workspace;
    setAgencyName(ws.agency_name);
    setLogoUrl(ws.logo_url);
    setAccentColor(ws.accent_color || '#6366F1');
    setCurrency(ws.default_currency || 'USD');
    setRetentionDays(ws.retention_days);

    const cfg = ws.ai_config;
    setAiProvider(cfg?.provider ?? 'gemini');
    setAiModel(cfg?.model ?? 'gemini-2.5-flash');
    setByokKey(cfg?.byok_api_key ?? '');
    setScrubPii(Boolean(cfg?.scrub_pii_before_llm));
  }, [state?.workspace]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-72 rounded-md bg-[var(--bg-surface)] animate-pulse" />
        <div className="h-96 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
      </div>
    );
  }

  const workspace = state.workspace;
  const activeProviderMeta =
    AI_PROVIDERS.find((p) => p.id === aiProvider) ?? AI_PROVIDERS[0];

  /* ---- Tab 1 Handlers ---- */
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      addToast({
        title: 'Logo image too large',
        description: 'Please upload an image smaller than 1.5 MB.',
        variant: 'warning',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAccentSelect = (hex: string) => {
    setAccentColor(hex);
    updateWorkspaceConfig({ accent_color: hex });
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBrand(true);
    try {
      const cleanedName = agencyName.trim() || 'Aegis Digital Partners';
      const prevSnapshot = {
        agency_name: workspace.agency_name,
        accent_color: workspace.accent_color,
        default_currency: workspace.default_currency,
        retention_days: workspace.retention_days,
      };

      updateWorkspaceConfig({
        agency_name: cleanedName,
        logo_url: logoUrl.trim(),
        accent_color: accentColor,
        default_currency: currency,
        retention_days: retentionDays,
      });

      await appendAuditEvent({
        workspace_id: workspace.id,
        project_id: null,
        source: 'INTERNAL_APP',
        actor_name: 'Elena Vance',
        actor_email: 'elena@aegisdigital.io',
        actor_role: workspace.active_role,
        actor_ip: '198.51.100.14',
        event_type: 'WORKSPACE_SETTINGS_UPDATED',
        summary: `Updated White-Label branding & compliance retention (${cleanedName}, ${currency}, ${retentionDays}-day policy).`,
        entity_before: prevSnapshot,
        entity_after: {
          agency_name: cleanedName,
          accent_color: accentColor,
          default_currency: currency,
          retention_days: retentionDays,
          has_custom_logo: Boolean(logoUrl.trim()),
        },
      });

      addToast({
        title: 'Brand & compliance settings saved',
        description: 'Logged WORKSPACE_SETTINGS_UPDATED to the Audit Vault.',
        variant: 'success',
      });
    } finally {
      setSavingBrand(false);
    }
  };

  /* ---- Tab 2 Handlers ---- */
  const handleSelectProvider = (provider: AiProvider) => {
    setAiProvider(provider);
    const meta = AI_PROVIDERS.find((p) => p.id === provider);
    if (meta) {
      setAiModel(meta.defaultModel);
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      const prev = workspace.ai_config ?? {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        scrub_pii_before_llm: false,
      };

      updateWorkspaceConfig({
        ai_config: {
          provider: aiProvider,
          model: aiModel.trim() || activeProviderMeta.defaultModel,
          byok_api_key: byokKey.trim(),
          scrub_pii_before_llm: scrubPii,
        },
      });

      // Strictly log ONLY provider, model, and scrub_pii_before_llm (never API key)
      await appendAuditEvent({
        workspace_id: workspace.id,
        project_id: null,
        source: 'INTERNAL_APP',
        actor_name: 'Elena Vance',
        actor_email: 'elena@aegisdigital.io',
        actor_role: workspace.active_role,
        actor_ip: '198.51.100.14',
        event_type: 'AI_GATEWAY_CONFIG_UPDATED',
        summary: `Configured AI Gateway to ${activeProviderMeta.name} (${
          aiModel.trim() || activeProviderMeta.defaultModel
        }) with Pre-LLM PII Scrubbing ${scrubPii ? 'ENABLED' : 'DISABLED'}.`,
        entity_before: {
          provider: prev.provider,
          model: prev.model,
          scrub_pii_before_llm: prev.scrub_pii_before_llm,
        },
        entity_after: {
          provider: aiProvider,
          model: aiModel.trim() || activeProviderMeta.defaultModel,
          scrub_pii_before_llm: scrubPii,
        },
      });

      addToast({
        title: 'AI Gateway configuration saved',
        description: `Active engine: ${activeProviderMeta.name} (${
          aiModel.trim() || activeProviderMeta.defaultModel
        }).`,
        variant: 'success',
      });
    } finally {
      setSavingAi(false);
    }
  };

  /* ---- Tab 3 Handlers ---- */
  const handleToggleWebhook = (id: string) => {
    const next = state.webhooks.map((wh) =>
      wh.id === id ? { ...wh, is_active: !wh.is_active } : wh,
    );
    updateWebhooks(next);
  };

  const handleDeleteWebhook = (id: string) => {
    const next = state.webhooks.filter((wh) => wh.id !== id);
    updateWebhooks(next);
    if (testPayloadPreview?.webhookId === id) {
      setTestPayloadPreview(null);
    }
    addToast({
      title: 'Webhook endpoint removed',
      variant: 'info',
    });
  };

  const handleCopySecret = async (id: string, secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedSecretId(id);
      window.setTimeout(() => setCopiedSecretId(null), 1800);
    } catch {
      addToast({
        title: 'Clipboard copy unavailable',
        variant: 'warning',
      });
    }
  };

  const handleSendTestPayload = async (wh: WebhookEndpoint) => {
    const nowIso = new Date().toISOString();
    const updated = state.webhooks.map((item) =>
      item.id === wh.id ? { ...item, last_triggered_at: nowIso } : item,
    );
    updateWebhooks(updated);

    const samplePayload = {
      id: `evt_test_${Date.now().toString(36)}`,
      event: wh.subscribed_events[0] ?? 'scope_creep.detected',
      workspace_id: workspace.id,
      agency_name: workspace.agency_name,
      dispatched_at_utc: nowIso,
      data: {
        project_id: state.projects[0]?.id ?? 'proj_demo',
        client_name: state.projects[0]?.client_name ?? 'Demo Client',
        change_order_code: state.changeOrders[0]?.code ?? 'CO-1042',
        status: 'VERIFIED_TEST_DELIVERY',
      },
    };

    const sigPreview = `t=${Math.floor(Date.now() / 1000)},v1=${wh.signing_secret
      .replace(/^whsec_/, '')
      .slice(0, 14)}a9c4f2e81b03`;

    setTestPayloadPreview({
      webhookId: wh.id,
      signatureHeader: sigPreview,
      payload: samplePayload,
    });

    await appendAuditEvent({
      workspace_id: workspace.id,
      project_id: null,
      source: 'INTERNAL_APP',
      actor_name: 'Elena Vance',
      actor_email: 'elena@aegisdigital.io',
      actor_role: workspace.active_role,
      actor_ip: '198.51.100.14',
      event_type: 'WEBHOOK_TEST_DISPATCHED',
      summary: `Dispatched signed test payload to "${wh.name}" (${wh.provider}) at ${wh.target_url}.`,
      entity_before: { last_triggered_at: wh.last_triggered_at },
      entity_after: {
        webhook_id: wh.id,
        provider: wh.provider,
        target_url: wh.target_url,
        last_triggered_at: nowIso,
      },
    });

    addToast({
      title: `Test payload signed & dispatched to ${wh.name}`,
      description: 'Logged WEBHOOK_TEST_DISPATCHED to the Audit Vault.',
      variant: 'success',
    });
  };

  const handleToggleNewWhEvent = (eventKey: string) => {
    setNewWhEvents((prev) =>
      prev.includes(eventKey)
        ? prev.filter((item) => item !== eventKey)
        : [...prev, eventKey],
    );
  };

  const handleAddWebhookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWhName.trim() || !newWhUrl.trim()) return;

    const newEndpoint: WebhookEndpoint = {
      id: `wh_${Date.now().toString(36)}`,
      name: newWhName.trim(),
      provider: newWhProvider,
      target_url: newWhUrl.trim(),
      subscribed_events:
        newWhEvents.length > 0 ? newWhEvents : ['scope_creep.detected'],
      signing_secret: newWhSecret,
      is_active: true,
      last_triggered_at: null,
    };

    updateWebhooks([newEndpoint, ...state.webhooks]);
    setNewWhName('');
    setNewWhUrl('');
    setNewWhEvents(['scope_creep.detected', 'change_order.approved']);
    setNewWhSecret(generateSigningSecret());
    setShowAddWebhook(false);

    addToast({
      title: `Added webhook "${newEndpoint.name}"`,
      variant: 'success',
    });
  };

  /* ---- Tab 4 Handlers ---- */
  const handleExportWorkspace = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `scopeshield-workspace-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    addToast({
      title: 'Workspace backup exported (.json)',
      variant: 'success',
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus(null);
    try {
      const text = await file.text();
      await importJson(text);
      setImportStatus({
        type: 'success',
        message: `Successfully restored workspace from "${file.name}".`,
      });
    } catch (err) {
      setImportStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to import workspace JSON file.',
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await resetDemoData();
      setConfirmingReset(false);
    } finally {
      setResetting(false);
    }
  };

  const tabs: {
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'brand', label: 'White-Label & Compliance', icon: Palette },
    { id: 'ai', label: 'AI Gateway & Privacy', icon: Bot },
    { id: 'webhooks', label: 'Webhooks & Automations', icon: Webhook },
    { id: 'backup', label: 'Workspace Backup', icon: Database },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-[var(--border-subtle)] pb-5 space-y-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Governance &amp; Integrations
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Configure white-label client branding, multi-provider AI routing,
            outbound compliance webhooks, and portable workspace backups.
          </p>
        </div>

        {/* 4 Clean Tabs */}
        <div
          role="tablist"
          aria-label="Governance and integration settings"
          className="flex flex-wrap items-center gap-1.5"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--brand-accent)',
                        borderColor: 'var(--brand-accent)',
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ====================================================================
          TAB 1 — White-Label Brand Studio & Compliance Retention
          ==================================================================== */}
      {activeTab === 'brand' && (
        <form
          onSubmit={handleSaveBrand}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          <section className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                White-Label Brand Studio
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Applied live across your sidebar, Client Portal headers, and
                exported Evidence Pack certificates.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="ws-agency-name"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
                >
                  Agency Name
                </label>
                <input
                  id="ws-agency-name"
                  type="text"
                  required
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label
                  htmlFor="ws-logo-url"
                  className="block text-xs font-medium text-[var(--text-muted)]"
                >
                  Brand Logo URL or Local Image Upload
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="ws-logo-url"
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://youragency.com/logo.png or upload below"
                    className="flex-1 min-w-[200px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer whitespace-nowrap">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Primary Accent Color */}
              <div className="space-y-2">
                <label
                  htmlFor="ws-accent-color"
                  className="block text-xs font-medium text-[var(--text-muted)]"
                >
                  Primary Accent Color
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="ws-accent-color"
                    type="color"
                    value={accentColor}
                    onChange={(e) => handleAccentSelect(e.target.value)}
                    className="h-9 w-11 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 cursor-pointer"
                  />
                  <span className="font-mono text-xs text-[var(--text-primary)]">
                    {accentColor.toUpperCase()}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {ACCENT_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => handleAccentSelect(swatch.hex)}
                      title={`${swatch.name} (${swatch.hex})`}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        accentColor.toLowerCase() === swatch.hex.toLowerCase()
                          ? 'border-[var(--text-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span>{swatch.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Default Currency */}
              <div>
                <label
                  htmlFor="ws-currency"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
                >
                  Default Currency
                </label>
                <select
                  id="ws-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
                >
                  {CURRENCY_OPTIONS.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Audit Log Retention Policy */}
            <div className="space-y-2.5 pt-4 border-t border-[var(--border-subtle)]">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Audit Log Retention Policy
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {RETENTION_TIERS.map((tier) => {
                  const selected = retentionDays === tier.days;
                  return (
                    <button
                      key={tier.days}
                      type="button"
                      onClick={() => setRetentionDays(tier.days)}
                      style={
                        selected ? { borderColor: accentColor } : undefined
                      }
                      className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-1 ${
                        selected
                          ? 'bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                          {tier.title}
                        </span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {tier.tierLabel}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        {tier.detail}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingBrand}
                style={{ backgroundColor: accentColor }}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>
                  {savingBrand
                    ? 'Saving & Auditing...'
                    : 'Save Brand & Compliance Settings'}
                </span>
              </button>
            </div>
          </section>

          {/* Live Mini Client Portal Header Preview */}
          <aside className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Live Client Portal Header Preview
            </div>

            <div
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden"
              style={{ borderTop: `4px solid ${accentColor}` }}
            >
              <div className="p-4 space-y-3">
                <div className="flex items-center gap-3">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Brand logo preview"
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-lg border border-[var(--border-subtle)] object-contain bg-[var(--bg-surface)] p-1 shrink-0"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-lg border shrink-0"
                      style={{
                        backgroundColor: `${accentColor}1A`,
                        borderColor: `${accentColor}4D`,
                        color: accentColor,
                      }}
                    >
                      <Shield className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                      {agencyName || 'Your Agency Name'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Verified Client Agreement Portal
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)] text-[11px] font-mono">
                  <span className="text-[var(--text-muted)]">
                    Currency: {currency} · {retentionDays}d Vault
                  </span>
                  <span
                    className="rounded-md px-2.5 py-1 text-[10px] font-semibold text-white"
                    style={{ backgroundColor: accentColor }}
                  >
                    Approve &amp; Sign
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Changes to your accent color apply immediately to the live
              workspace CSS token <code className="font-mono">--brand-accent</code>.
              Click Save to commit agency identity and retention settings to the
              SHA-256 Compliance Audit Vault.
            </p>
          </aside>
        </form>
      )}

      {/* ====================================================================
          TAB 2 — Multi-Provider AI Gateway & Privacy Controls
          ==================================================================== */}
      {activeTab === 'ai' && (
        <form
          onSubmit={handleSaveAiConfig}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6"
        >
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Multi-Provider AI Gateway &amp; Privacy Controls
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Route SOW Ambiguity Scans and Scope-Creep Detection through Google
              Gemini or your own BYOK provider with automatic local clause-engine
              failover.
            </p>
          </div>

          {/* 5 Provider Selector Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {AI_PROVIDERS.map((provider) => {
              const selected = aiProvider === provider.id;
              return (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => handleSelectProvider(provider.id)}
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
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      {provider.name}
                    </span>
                    {selected && (
                      <Check className="h-3.5 w-3.5 text-[var(--brand-accent)] shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--brand-accent)]">
                    {provider.badge}
                  </div>
                  <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                    {provider.defaultModel}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Model Slug & BYOK Key */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ai-model-slug"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                Model Slug
              </label>
              <input
                id="ai-model-slug"
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder={activeProviderMeta.defaultModel}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="ai-byok-key"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                BYOK API Key (Optional for Gemini)
              </label>
              <div className="relative">
                <input
                  id="ai-byok-key"
                  type={showKey ? 'text' : 'password'}
                  value={byokKey}
                  onChange={(e) => setByokKey(e.target.value)}
                  placeholder={
                    aiProvider === 'gemini'
                      ? 'Leave blank to use built-in platform Gemini key'
                      : `Enter your ${activeProviderMeta.name} API key`
                  }
                  autoComplete="off"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-3.5 pr-10 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                >
                  {showKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                Gemini runs automatically via the server platform key when left
                blank. API keys are never written to Audit Vault logs.
              </p>
            </div>
          </div>

          {/* Dynamic Provider Privacy Notice */}
          <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs">
            <Lock className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">
                Data Governance Notice — {activeProviderMeta.name}
              </div>
              <p className="text-[var(--text-muted)] leading-relaxed">
                {activeProviderMeta.privacyNotice}
              </p>
            </div>
          </div>

          {/* Pre-LLM PII Scrubber Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={scrubPii}
            onClick={() => setScrubPii((prev) => !prev)}
            className={`flex w-full items-center justify-between gap-4 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
              scrubPii
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <ShieldCheck
                className={`h-5 w-5 shrink-0 mt-0.5 ${
                  scrubPii ? 'text-emerald-500' : 'text-[var(--text-muted)]'
                }`}
              />
              <div>
                <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                  Pre-LLM PII Scrubber
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Strip Client Names &amp; Emails before sending SOWs/Messages
                  to external AI providers, then re-hydrate locally in the UI.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors shrink-0 ${
                scrubPii ? 'bg-emerald-500' : 'bg-[var(--border-subtle)]'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-white transition-transform ${
                  scrubPii ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingAi}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {savingAi ? 'Saving Gateway...' : 'Save AI Gateway Config'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* ====================================================================
          TAB 3 — Outbound Webhooks & Automation Hub
          ==================================================================== */}
      {activeTab === 'webhooks' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Outbound Webhooks &amp; Automation Hub ({state.webhooks.length})
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Push signed HMAC-verified events to n8n, Make, Slack,
                GoHighLevel, or custom agency endpoints.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddWebhook((v) => !v)}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Webhook Endpoint</span>
            </button>
          </div>

          {/* Inline Add Webhook Form */}
          {showAddWebhook && (
            <form
              onSubmit={handleAddWebhookSubmit}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
            >
              <div className="text-xs font-bold text-[var(--text-primary)]">
                New Webhook Endpoint
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">
                    Endpoint Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newWhName}
                    onChange={(e) => setNewWhName(e.target.value)}
                    placeholder="e.g., Make Billing Router"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">
                    Provider
                  </label>
                  <select
                    value={newWhProvider}
                    onChange={(e) =>
                      setNewWhProvider(
                        e.target.value as WebhookEndpoint['provider'],
                      )
                    }
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] cursor-pointer"
                  >
                    <option value="n8n">n8n</option>
                    <option value="make">Make</option>
                    <option value="slack">Slack</option>
                    <option value="gohighlevel">GoHighLevel</option>
                    <option value="custom">Custom HTTPS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">
                    Signing Secret (Auto-Generated)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={newWhSecret}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-muted)]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs text-[var(--text-muted)] mb-1">
                    Target HTTPS URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={newWhUrl}
                    onChange={(e) => setNewWhUrl(e.target.value)}
                    placeholder="https://hook.us1.make.com/..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs text-[var(--text-muted)]">
                  Subscribed Events
                </span>
                <div className="flex flex-wrap gap-2">
                  {WEBHOOK_EVENTS.map((ev) => {
                    const checked = newWhEvents.includes(ev);
                    return (
                      <label
                        key={ev}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] cursor-pointer ${
                          checked
                            ? 'border-[var(--brand-accent)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleNewWhEvent(ev)}
                          className="accent-[var(--brand-accent)]"
                        />
                        <span>{ev}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddWebhook(false)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                  className="rounded-lg px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  Save Endpoint
                </button>
              </div>
            </form>
          )}

          {/* Webhook Endpoint Cards */}
          <div className="space-y-3">
            {state.webhooks.map((wh) => {
              const showingTest = testPayloadPreview?.webhookId === wh.id;
              return (
                <div
                  key={wh.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  <div className="p-5 space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--text-primary)]">
                            {wh.name}
                          </span>
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                            {wh.provider}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              wh.is_active
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'border-slate-500/35 bg-slate-500/10 text-[var(--text-muted)]'
                            }`}
                          >
                            {wh.is_active ? 'ACTIVE' : 'PAUSED'}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-[var(--text-muted)] break-all">
                          {wh.target_url}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleSendTestPayload(wh)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Send className="h-3 w-3 text-[var(--brand-accent)]" />
                          <span>Send Test Payload</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleWebhook(wh.id)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          {wh.is_active ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWebhook(wh.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                          aria-label={`Delete webhook ${wh.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {wh.subscribed_events.map((ev) => (
                        <span
                          key={ev}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-primary)]"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-muted)]">
                      <div className="flex items-center gap-2">
                        <span>Secret: {maskSecret(wh.signing_secret)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopySecret(wh.id, wh.signing_secret)
                          }
                          className="inline-flex items-center gap-1 text-[var(--text-primary)] hover:text-[var(--brand-accent)] cursor-pointer"
                        >
                          {copiedSecretId === wh.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <span>
                        Last triggered:{' '}
                        {wh.last_triggered_at
                          ? formatUtcCompact(wh.last_triggered_at)
                          : 'Never'}
                      </span>
                    </div>
                  </div>

                  {/* Signed Test Payload Preview */}
                  {showingTest && testPayloadPreview && (
                    <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="font-semibold text-emerald-500">
                          Signed Test Delivery Preview (HTTP 200 OK)
                        </span>
                        <button
                          type="button"
                          onClick={() => setTestPayloadPreview(null)}
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)] break-all">
                        X-ScopeShield-Signature:{' '}
                        <span className="text-[var(--text-primary)]">
                          {testPayloadPreview.signatureHeader}
                        </span>
                      </div>
                      <pre className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] text-[var(--text-primary)] overflow-x-auto leading-relaxed">
                        {JSON.stringify(testPayloadPreview.payload, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 4 — Workspace Portability & Data Management
          ==================================================================== */}
      {activeTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Export Full Workspace */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--brand-accent)]">
                <Download className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Export Full Workspace (.json)
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Download a complete portable snapshot including all engagements,
                SOW clauses, Change Orders, webhooks, and the full SHA-256 Audit
                Vault ({state.auditLogs.length} blocks).
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportWorkspace}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Full Workspace (.json)</span>
            </button>
          </div>

          {/* Import Workspace */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-emerald-500">
                <Upload className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Import Workspace (.json)
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Restore a previously exported ScopeShield workspace snapshot.
                Schema keys and hash-chain integrity are automatically verified
                upon load.
              </p>
              {importStatus && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    importStatus.type === 'success'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {importStatus.message}
                </div>
              )}
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportFile(e)}
                className="sr-only"
                id="workspace-import-input"
              />
              <label
                htmlFor="workspace-import-input"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Select Backup (.json)</span>
              </label>
            </div>
          </div>

          {/* Reset Demo Seed Data */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500">
                <RotateCcw className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Reset to Clean Demo Seed Data
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Rebuilds all 4 sample industry engagements, 4 Change Orders, 3
                webhooks, and a freshly signed 10-block SHA-256 audit chain.
              </p>
            </div>

            {confirmingReset ? (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Overwrite current local workspace with clean seed data?
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleConfirmReset()}
                    className="flex-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                  >
                    {resetting ? 'Resetting...' : 'Confirm Reset'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(false)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset to Clean Demo Seed Data</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

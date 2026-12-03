import { useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useParams,
} from 'react-router-dom';
import {
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import {
  INDUSTRY_LABELS,
  Layout,
  ROLE_META,
  VERTICAL_OPTIONS,
} from './components/Layout';
import { CommandCenter } from './pages/CommandCenter';
import { ProjectsScopeGuard } from './pages/ProjectsScopeGuard';

function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

interface WorkspacePreviewProps {
  title: string;
  description: string;
  showChainTest?: boolean;
  showPortalToken?: boolean;
  showWorkspaceControls?: boolean;
}

function WorkspacePreviewView({
  title,
  description,
  showChainTest = false,
  showPortalToken = false,
  showWorkspaceControls = false,
}: WorkspacePreviewProps) {
  const {
    state,
    isLoading,
    chainStatus,
    verticalFilter,
    runChainVerification,
    resetDemoData,
    addToast,
  } = useApp();
  const { token } = useParams<{ token?: string }>();
  const [verifying, setVerifying] = useState(false);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 rounded-md bg-[var(--bg-surface)] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  const currency = state.workspace.default_currency;
  const activeRoleLabel = ROLE_META[state.workspace.active_role].label;
  const activeIndustryLabel =
    VERTICAL_OPTIONS.find((v) => v.value === verticalFilter)?.label ??
    'All Industries';

  const filteredProjects =
    verticalFilter === 'all'
      ? state.projects
      : state.projects.filter((p) => p.vertical === verticalFilter);

  const filteredProjectIds = new Set(filteredProjects.map((p) => p.id));
  const filteredChangeOrders =
    verticalFilter === 'all'
      ? state.changeOrders
      : state.changeOrders.filter((co) =>
          filteredProjectIds.has(co.project_id),
        );

  const totalBaseValue = filteredProjects.reduce(
    (sum, p) => sum + p.base_value,
    0,
  );
  const totalCoDelta = filteredChangeOrders.reduce(
    (sum, co) => sum + co.price_delta,
    0,
  );
  const latestBlock = state.auditLogs[state.auditLogs.length - 1] ?? null;

  const matchedPortalProject = token
    ? state.projects.find((p) => p.portal_token === token) ?? null
    : null;

  const handleVerifyChainNow = async () => {
    setVerifying(true);
    try {
      const result = await runChainVerification();
      if (result) {
        addToast({
          title: result.isValid
            ? `Hash chain verified (${result.totalBlocks} blocks intact)`
            : `Tamper detected at block #${result.brokenBlockIndex}`,
          description: `Verified via Web Crypto SHA-256 at ${new Date(
            result.verifiedAt,
          ).toLocaleTimeString()}`,
          variant: result.isValid ? 'success' : 'error',
        });
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border-subtle)] pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span>{state.workspace.agency_name}</span>
            <span aria-hidden="true">·</span>
            <span>Role: {activeRoleLabel}</span>
            <span aria-hidden="true">·</span>
            <span>Industry Filter: {activeIndustryLabel}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            {title}
          </h1>
          <p className="text-sm text-[var(--text-muted)] max-w-2xl">
            {description}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {showChainTest && (
            <button
              type="button"
              onClick={handleVerifyChainNow}
              disabled={verifying}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`}
              />
              <span>
                {verifying ? 'Verifying SHA-256...' : 'Verify Hash Chain Now'}
              </span>
            </button>
          )}
          {showWorkspaceControls && (
            <button
              type="button"
              onClick={() => void resetDemoData()}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Workspace Data</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Summary Metrics */}
      <section
        aria-label="Workspace summary metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Engagements in Scope
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {filteredProjects.length}
            <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
              / {state.projects.length} total
            </span>
          </div>
          <div className="mt-2 text-xs text-[var(--text-muted)]">
            {filteredProjects.filter((p) => p.status === 'locked').length}{' '}
            locked SOWs ·{' '}
            {filteredProjects.filter((p) => p.status === 'draft').length} draft
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Change Orders Tracked
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {filteredChangeOrders.length}
          </div>
          <div className="mt-2 font-mono text-xs text-[var(--text-muted)] tabular-nums">
            +{formatCurrency(totalCoDelta, currency)} captured delta
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Protected Contract Value
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {formatCurrency(totalBaseValue, currency)}
          </div>
          <div className="mt-2 text-xs text-[var(--text-muted)]">
            {state.templates.length} industry templates ·{' '}
            {state.webhooks.length} webhooks
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            SHA-256 Audit Ledger
          </div>
          <div className="mt-2 flex items-center gap-2">
            {chainStatus?.isValid !== false ? (
              <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-rose-500 shrink-0" />
            )}
            <span className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
              {chainStatus?.totalBlocks ?? state.auditLogs.length}
            </span>
            <span className="text-xs text-[var(--text-muted)]">blocks</span>
          </div>
          <div className="mt-2 font-mono text-xs text-[var(--text-muted)]">
            {chainStatus?.isValid !== false
              ? 'Integrity: VERIFIED'
              : `Broken at #${chainStatus.brokenBlockIndex}`}
          </div>
        </div>
      </section>

      {/* Portal Token Session Card */}
      {showPortalToken && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Resolved Client Portal Session
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              token: {token ?? 'none'}
            </span>
          </div>
          {matchedPortalProject ? (
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <div className="text-xs text-[var(--text-muted)]">Client</div>
                <div className="mt-1 font-semibold text-[var(--text-primary)]">
                  {matchedPortalProject.client_name}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {matchedPortalProject.client_contact_name} ·{' '}
                  {matchedPortalProject.client_contact_email}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--text-muted)]">
                  Engagement &amp; SOW Version
                </div>
                <div className="mt-1 font-medium text-[var(--text-primary)]">
                  {matchedPortalProject.title}
                </div>
                <div className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                  {matchedPortalProject.current_version} ·{' '}
                  {formatCurrency(matchedPortalProject.base_value, currency)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--text-muted)]">
                  Pending Change Orders
                </div>
                <div className="mt-1 font-mono text-base font-semibold text-[var(--text-primary)]">
                  {
                    state.changeOrders.filter(
                      (co) =>
                        co.project_id === matchedPortalProject.id &&
                        co.status === 'SENT_TO_CLIENT',
                    ).length
                  }{' '}
                  awaiting signature
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              No engagement matched portal token{' '}
              <code className="font-mono">{token}</code>.
            </p>
          )}
        </section>
      )}

      {/* Cryptographic Chain Digest & Portfolio Snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Latest Cryptographic Audit Block
            </h2>
            {latestBlock && (
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Block #{latestBlock.block_index}
              </span>
            )}
          </div>

          {latestBlock ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {latestBlock.event_type}
                  </span>
                  <span className="font-mono text-[var(--text-muted)]">
                    {latestBlock.source}
                  </span>
                </div>
                <p className="text-[var(--text-muted)] leading-relaxed">
                  {latestBlock.summary}
                </p>
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1 font-mono text-[11px]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--text-muted)]">SHA-256</span>
                    <span className="text-[var(--text-primary)] truncate">
                      {latestBlock.event_hash}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--text-muted)]">Prev Hash</span>
                    <span className="text-[var(--text-muted)] truncate">
                      {latestBlock.prev_hash}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--text-muted)]">UTC Time</span>
                    <span className="text-[var(--text-muted)]">
                      {latestBlock.created_at_utc}
                    </span>
                  </div>
                </div>
              </div>

              {chainStatus && (
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono">
                  <span className="inline-flex items-center gap-1.5 text-emerald-500">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {chainStatus.isValid
                        ? `All ${chainStatus.totalBlocks} blocks verified via Web Crypto API`
                        : `Verification failed at block #${chainStatus.brokenBlockIndex}`}
                    </span>
                  </span>
                  <span>
                    {new Date(chainStatus.verifiedAt).toLocaleTimeString()}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              No audit events logged yet.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Active Agency Portfolio
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {filteredProjects.length} shown
            </span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="flex items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text-primary)] truncate">
                    {project.client_name}
                  </div>
                  <div className="text-[var(--text-muted)] truncate">
                    {project.title} · {INDUSTRY_LABELS[project.vertical]}
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {formatCurrency(project.base_value, currency)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {project.current_version} · {project.status}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<CommandCenter />} />
            <Route path="/projects" element={<ProjectsScopeGuard />} />
            <Route
              path="/creep-detector"
              element={
                <WorkspacePreviewView
                  title="AI Creep Detector"
                  description="Evaluate client Slack threads, emails, or support tickets against locked SOW clauses to flag out-of-scope requests and draft Change Orders."
                />
              }
            />
            <Route
              path="/change-orders"
              element={
                <WorkspacePreviewView
                  title="Change Orders Pipeline"
                  description="Track detected, drafted, sent, and client-approved Change Orders with pricing deltas, schedule adjustments, and signature telemetry."
                />
              }
            />
            <Route
              path="/audit-vault"
              element={
                <WorkspacePreviewView
                  title="Compliance Audit Vault"
                  description="Tamper-evident SHA-256 hash-chained ledger of every SOW lock, usage increment, webhook event, and client signature with one-click verification."
                  showChainTest
                />
              }
            />
            <Route
              path="/portal/:token"
              element={
                <WorkspacePreviewView
                  title="Client Portal Preview"
                  description="Client-facing view for reviewing locked SOW clauses and e-signing pending Change Orders with verifiable IP and browser telemetry."
                  showPortalToken
                />
              }
            />
            <Route
              path="/settings"
              element={
                <WorkspacePreviewView
                  title="Governance & Integrations"
                  description="Agency workspace branding, accent palette, audit retention policies, webhook endpoints, and portable JSON backups."
                  showWorkspaceControls
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </AppProvider>
  );
}

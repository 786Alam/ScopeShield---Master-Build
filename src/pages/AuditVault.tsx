import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Webhook,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  EvidenceBundleModal,
  IngestExternalEventModal,
} from '../components/AuditModals';
import type { AuditSource, Project } from '../types';

const SOURCE_FILTERS: { value: AuditSource | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All Sources' },
  { value: 'INTERNAL_APP', label: 'INTERNAL_APP' },
  { value: 'CLIENT_PORTAL', label: 'CLIENT_PORTAL' },
  { value: 'WEBHOOK_N8N', label: 'WEBHOOK_N8N' },
  { value: 'WEBHOOK_SLACK', label: 'WEBHOOK_SLACK' },
  { value: 'WEBHOOK_CRM', label: 'WEBHOOK_CRM' },
];

const SOURCE_BADGE_STYLES: Record<AuditSource, string> = {
  INTERNAL_APP:
    'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  CLIENT_PORTAL:
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  WEBHOOK_N8N:
    'border-indigo-500/35 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
  WEBHOOK_SLACK:
    'border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-400',
  WEBHOOK_CRM:
    'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400',
};

function formatUtcCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function AuditVault() {
  const {
    state,
    isLoading,
    chainStatus,
    runChainVerification,
    tamperAuditEventForDemo,
    restoreAuditChainIntegrity,
    addToast,
  } = useApp();

  const [sourceFilter, setSourceFilter] = useState<AuditSource | 'ALL'>('ALL');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [verifying, setVerifying] = useState<boolean>(false);
  const [restoring, setRestoring] = useState<boolean>(false);
  const [copiedHashKey, setCopiedHashKey] = useState<string | null>(null);

  const [ingestModalOpen, setIngestModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    if (!state) return map;
    for (const p of state.projects) {
      map.set(p.id, p);
    }
    return map;
  }, [state]);

  const filteredLogs = useMemo(() => {
    if (!state) return [];
    const q = searchQuery.trim().toLowerCase();

    const matched = state.auditLogs.filter((log) => {
      if (sourceFilter !== 'ALL' && log.source !== sourceFilter) return false;
      if (projectFilter !== 'all' && log.project_id !== projectFilter) {
        return false;
      }
      if (q) {
        const hitType = log.event_type.toLowerCase().includes(q);
        const hitSummary = log.summary.toLowerCase().includes(q);
        const hitActor = log.actor_name.toLowerCase().includes(q);
        const hitHash = log.event_hash.toLowerCase().includes(q);
        if (!hitType && !hitSummary && !hitActor && !hitHash) return false;
      }
      return true;
    });

    return sortOrder === 'newest' ? [...matched].reverse() : matched;
  }, [state, sourceFilter, projectFilter, searchQuery, sortOrder]);

  if (isLoading || !state) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
        <div className="h-96 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] animate-pulse" />
      </div>
    );
  }

  const isChainValid = chainStatus ? chainStatus.isValid : true;
  const totalBlocks = chainStatus?.totalBlocks ?? state.auditLogs.length;
  const brokenBlockIndex = chainStatus?.brokenBlockIndex ?? null;
  const headBlock = state.auditLogs[state.auditLogs.length - 1] ?? null;

  const handleVerifyChain = async () => {
    setVerifying(true);
    try {
      const result = await runChainVerification();
      if (result) {
        addToast({
          title: result.isValid
            ? `SHA-256 Chain Verified (${result.totalBlocks} blocks intact)`
            : `Tamper Detected at Block #${result.brokenBlockIndex}`,
          description: `Cryptographic check completed at ${new Date(
            result.verifiedAt,
          ).toLocaleTimeString()}.`,
          variant: result.isValid ? 'success' : 'error',
        });
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleSimulateTamper = () => {
    if (state.auditLogs.length === 0) return;
    // Prefer Block #3 (index 2) or midpoint block so downstream cascade is clearly visible
    const targetIdx =
      state.auditLogs.length >= 4
        ? 2
        : Math.max(0, Math.floor(state.auditLogs.length / 2));
    const targetBlock = state.auditLogs[targetIdx];
    const tamperedSummary = `${targetBlock.summary} [TAMPERED: base_value altered without authorization]`;

    tamperAuditEventForDemo(targetBlock.id, tamperedSummary);
    setExpandedId(targetBlock.id);
    addToast({
      title: `Simulated tamper on Block #${targetBlock.block_index}`,
      description:
        'SHA-256 recomputation mismatch detected across this block and all downstream links.',
      variant: 'error',
    });
  };

  const handleTamperSpecificBlock = (eventId: string, blockIndex: number, currentSummary: string) => {
    tamperAuditEventForDemo(
      eventId,
      `${currentSummary} [TAMPERED IN DEMO]`,
    );
    addToast({
      title: `Simulated tamper on Block #${blockIndex}`,
      description: 'Hash chain verification immediately flagged the altered record.',
      variant: 'error',
    });
  };

  const handleRestoreIntegrity = async () => {
    setRestoring(true);
    try {
      await restoreAuditChainIntegrity();
      addToast({
        title: 'Audit chain integrity restored',
        description:
          'All historical blocks verified against their cryptographic SHA-256 digests.',
        variant: 'success',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleCopyHash = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedHashKey(key);
      window.setTimeout(() => setCopiedHashKey(null), 1800);
    } catch {
      addToast({
        title: 'Clipboard copy unavailable',
        variant: 'warning',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Cryptographic Integrity Hero Banner */}
      <section
        className={`rounded-xl border p-5 sm:p-6 space-y-5 ${
          isChainValid
            ? 'border-emerald-500/30 bg-emerald-500/5'
            : 'border-rose-500/45 bg-rose-500/10'
        }`}
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-bold tracking-tight ${
                  isChainValid
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'border-rose-500/50 bg-rose-500/20 text-rose-600 dark:text-rose-400'
                }`}
              >
                {isChainValid ? (
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {isChainValid
                    ? 'VERIFIED — LEDGER INTEGRITY INTACT'
                    : `TAMPER DETECTED — BLOCK #${brokenBlockIndex} COMPROMISED`}
                </span>
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {totalBlocks} chained SHA-256 blocks
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Compliance Audit Vault
            </h1>
            <p className="text-sm text-[var(--text-muted)] max-w-2xl">
              {isChainValid
                ? 'Every SOW lock, scope burn event, Change Order approval, and external webhook is cryptographically linked using browser-native Web Crypto SHA-256.'
                : `Block #${brokenBlockIndex} failed SHA-256 digest recomputation. Every subsequent block in the chain is invalidated until integrity is restored.`}
            </p>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              disabled={verifying}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`}
              />
              <span>
                {verifying ? 'Verifying...' : 'Verify Chain Integrity'}
              </span>
            </button>

            {isChainValid ? (
              <button
                type="button"
                onClick={handleSimulateTamper}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Simulate Record Tamper</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleRestoreIntegrity()}
                disabled={restoring}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <RotateCcw
                  className={`h-3.5 w-3.5 ${restoring ? 'animate-spin' : ''}`}
                />
                <span>
                  {restoring ? 'Restoring...' : 'Restore Integrity'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIngestModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Webhook className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
              <span>+ Ingest External Event</span>
            </button>

            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              style={{ backgroundColor: 'var(--brand-accent)' }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Evidence Pack</span>
            </button>
          </div>
        </div>

        {/* Cryptographic Metadata Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4 border-t border-[var(--border-subtle)] font-mono text-xs">
          <div>
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              Head Block SHA-256 Digest
            </div>
            <div
              className="mt-1 text-[var(--text-primary)] truncate"
              title={headBlock?.event_hash ?? ''}
            >
              {headBlock ? headBlock.event_hash : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              Last Cryptographic Verification
            </div>
            <div className="mt-1 text-[var(--text-primary)] tabular-nums">
              {chainStatus?.verifiedAt
                ? formatUtcCompact(chainStatus.verifiedAt)
                : 'Pending'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              Retention Policy &amp; Ledger Mode
            </div>
            <div className="mt-1 text-[var(--text-primary)]">
              {state.workspace.retention_days} days · Append-Only SHA-256 Chain
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Source Pills */}
          <div
            role="group"
            aria-label="Filter audit logs by event source"
            className="flex flex-wrap items-center gap-1.5"
          >
            {SOURCE_FILTERS.map((item) => {
              const active = sourceFilter === item.value;
              const count =
                item.value === 'ALL'
                  ? state.auditLogs.length
                  : state.auditLogs.filter((l) => l.source === item.value)
                      .length;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setSourceFilter(item.value)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--brand-accent)',
                          borderColor: 'var(--brand-accent)',
                        }
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className={item.value === 'ALL' ? '' : 'font-mono text-[11px]'}>
                    {item.label}
                  </span>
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

          {/* Sort Toggle */}
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer whitespace-nowrap"
          >
            <ArrowDownUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>
              {sortOrder === 'newest' ? 'Newest First' : 'Chronological (#1→N)'}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {/* Engagement Dropdown */}
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter audit logs by engagement"
            className="sm:w-72 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
          >
            <option value="all">All Engagements</option>
            {state.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.client_name} — {p.title}
              </option>
            ))}
          </select>

          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by event type, summary, actor, or SHA-256 hash..."
              aria-label="Search audit ledger"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
            />
          </div>
        </div>
      </section>

      {/* Hash-Chained Audit Ledger Table */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[11px] font-semibold text-[var(--text-muted)]">
                <th className="py-3 pl-4 pr-2 w-8" aria-label="Expand row" />
                <th className="py-3 px-3 whitespace-nowrap">Block #</th>
                <th className="py-3 px-3 whitespace-nowrap">Status</th>
                <th className="py-3 px-3 whitespace-nowrap">UTC Timestamp</th>
                <th className="py-3 px-3 whitespace-nowrap">Source</th>
                <th className="py-3 px-3 whitespace-nowrap">Event Type</th>
                <th className="py-3 px-3 whitespace-nowrap">Actor</th>
                <th className="py-3 px-3 min-w-[260px]">Summary</th>
                <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                  Event Hash
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-[var(--text-muted)]"
                  >
                    No audit blocks match your current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  const isBrokenOrigin =
                    !isChainValid &&
                    brokenBlockIndex !== null &&
                    log.block_index === brokenBlockIndex;
                  const isDownstreamInvalid =
                    !isChainValid &&
                    brokenBlockIndex !== null &&
                    log.block_index > brokenBlockIndex;
                  const linkedProj = log.project_id
                    ? projectMap.get(log.project_id)
                    : null;

                  const rowBgClass = isBrokenOrigin
                    ? 'bg-rose-500/12 hover:bg-rose-500/18'
                    : isDownstreamInvalid
                      ? 'bg-rose-500/5 hover:bg-rose-500/10'
                      : isExpanded
                        ? 'bg-[var(--bg-elevated)]/70'
                        : 'hover:bg-[var(--bg-elevated)]/45';

                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() =>
                          setExpandedId(isExpanded ? null : log.id)
                        }
                        className={`cursor-pointer transition-colors ${rowBgClass}`}
                      >
                        <td className="py-3 pl-4 pr-2 text-[var(--text-muted)]">
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-[var(--text-primary)] whitespace-nowrap tabular-nums">
                          #{String(log.block_index).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {isBrokenOrigin ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              BROKEN
                            </span>
                          ) : isDownstreamInvalid ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              DOWNSTREAM INVALID
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              INTACT
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                          {formatUtcCompact(log.created_at_utc)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              SOURCE_BADGE_STYLES[log.source]
                            }`}
                          >
                            {log.source}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)]">
                            {log.event_type}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-medium text-[var(--text-primary)]">
                            {log.actor_name}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--text-muted)]">
                            {log.actor_role}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[var(--text-primary)]">
                          <p className="line-clamp-2 leading-relaxed">
                            {log.summary}
                          </p>
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                          {log.event_hash.slice(0, 12)}…
                        </td>
                      </tr>

                      {/* Expanded Forensic Block Inspector */}
                      {isExpanded && (
                        <tr className="bg-[var(--bg-canvas)]/80">
                          <td colSpan={9} className="p-5">
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    Forensic Block #{log.block_index} Inspector
                                  </span>
                                  <span aria-hidden="true" className="text-[var(--text-muted)]">
                                    ·
                                  </span>
                                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                    ID: {log.id}
                                  </span>
                                  {linkedProj && (
                                    <>
                                      <span aria-hidden="true" className="text-[var(--text-muted)]">
                                        ·
                                      </span>
                                      <span className="text-[var(--text-muted)]">
                                        Engagement: {linkedProj.client_name}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {state.workspace.active_role === 'owner' &&
                                  isChainValid && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleTamperSpecificBlock(
                                          log.id,
                                          log.block_index,
                                          log.summary,
                                        );
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                                    >
                                      <AlertTriangle className="h-3 w-3" />
                                      <span>Tamper This Block (Demo)</span>
                                    </button>
                                  )}
                              </div>

                              {/* Full 64-char Hashes with Copy Buttons */}
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                                      Previous Block Hash (prev_hash)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleCopyHash(
                                          `${log.id}_prev`,
                                          log.prev_hash,
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                    >
                                      {copiedHashKey === `${log.id}_prev` ? (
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
                                  <div className="font-mono text-[11px] text-[var(--text-muted)] break-all">
                                    {log.prev_hash}
                                  </div>
                                </div>

                                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                                      Block SHA-256 Digest (event_hash)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleCopyHash(
                                          `${log.id}_curr`,
                                          log.event_hash,
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                    >
                                      {copiedHashKey === `${log.id}_curr` ? (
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
                                  <div className="font-mono text-[11px] text-[var(--text-primary)] break-all">
                                    {log.event_hash}
                                  </div>
                                </div>
                              </div>

                              {/* Forensic Actor Metadata */}
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[11px] font-mono">
                                <div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    ACTOR NAME
                                  </div>
                                  <div className="mt-0.5 text-[var(--text-primary)] truncate">
                                    {log.actor_name}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    ACTOR EMAIL
                                  </div>
                                  <div className="mt-0.5 text-[var(--text-primary)] truncate">
                                    {log.actor_email}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    ACTOR ROLE
                                  </div>
                                  <div className="mt-0.5 text-[var(--text-primary)]">
                                    {log.actor_role}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    SOURCE IP
                                  </div>
                                  <div className="mt-0.5 text-[var(--text-primary)]">
                                    {log.actor_ip}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    PROJECT ID
                                  </div>
                                  <div className="mt-0.5 text-[var(--text-primary)] truncate">
                                    {log.project_id ?? 'workspace'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-[var(--text-muted)]">
                                    CREATED UTC
                                  </div>
                                  <div className="mt-0.5 text-[var(--text-primary)] truncate">
                                    {log.created_at_utc}
                                  </div>
                                </div>
                              </div>

                              {/* Side-by-Side Entity Before / After JSON Viewers */}
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                                  <div className="px-3 py-2 border-b border-[var(--border-subtle)] font-mono text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                                    entity_before
                                  </div>
                                  <pre className="p-3 font-mono text-[11px] text-[var(--text-muted)] overflow-x-auto max-h-52 leading-relaxed">
                                    {log.entity_before
                                      ? JSON.stringify(
                                          log.entity_before,
                                          null,
                                          2,
                                        )
                                      : 'null'}
                                  </pre>
                                </div>

                                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                                  <div className="px-3 py-2 border-b border-[var(--border-subtle)] font-mono text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                                    entity_after
                                  </div>
                                  <pre className="p-3 font-mono text-[11px] text-[var(--text-primary)] overflow-x-auto max-h-52 leading-relaxed">
                                    {log.entity_after
                                      ? JSON.stringify(
                                          log.entity_after,
                                          null,
                                          2,
                                        )
                                      : 'null'}
                                  </pre>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modals */}
      <IngestExternalEventModal
        isOpen={ingestModalOpen}
        onClose={() => setIngestModalOpen(false)}
      />
      <EvidenceBundleModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}

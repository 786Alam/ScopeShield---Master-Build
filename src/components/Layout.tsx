import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  FileDiff,
  LayoutDashboard,
  Menu,
  Moon,
  Radar,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { IndustryVertical, UserRole } from '../types';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Command Center', to: '/', icon: LayoutDashboard },
  { label: 'Scope Guard & SOWs', to: '/projects', icon: FileCheck2 },
  { label: 'AI Creep Detector', to: '/creep-detector', icon: Radar },
  { label: 'Change Orders', to: '/change-orders', icon: FileDiff },
  { label: 'Compliance Audit Vault', to: '/audit-vault', icon: ShieldCheck },
  {
    label: 'Client Portal Preview',
    to: '/portal/vanguard-demo-token',
    icon: ExternalLink,
    matchPrefix: '/portal',
  },
  {
    label: 'Governance & Integrations',
    to: '/settings',
    icon: SlidersHorizontal,
  },
];

export const ROLE_META: Record<
  UserRole,
  { label: string; shortLabel: string; dotClass: string; badgeClass: string }
> = {
  owner: {
    label: 'Agency Owner',
    shortLabel: 'Owner',
    dotClass: 'bg-indigo-500',
    badgeClass: 'text-indigo-500 dark:text-indigo-400',
  },
  pm: {
    label: 'Project Manager',
    shortLabel: 'PM',
    dotClass: 'bg-sky-500',
    badgeClass: 'text-sky-600 dark:text-sky-400',
  },
  contractor: {
    label: 'Team / Contractor',
    shortLabel: 'Contractor',
    dotClass: 'bg-amber-500',
    badgeClass: 'text-amber-600 dark:text-amber-400',
  },
  client: {
    label: 'Client (Guest)',
    shortLabel: 'Client',
    dotClass: 'bg-emerald-500',
    badgeClass: 'text-emerald-600 dark:text-emerald-400',
  },
  auditor: {
    label: 'External Auditor',
    shortLabel: 'Auditor',
    dotClass: 'bg-rose-500',
    badgeClass: 'text-rose-600 dark:text-rose-400',
  },
};

export const INDUSTRY_LABELS: Record<IndustryVertical, string> = {
  marketing_creative: 'Marketing & Creative',
  dev_ai_automation: 'Software, Dev & AI',
  msp_it: 'MSP & IT Services',
  accounting_cfo: 'Accounting & CFO',
};

export const VERTICAL_OPTIONS: {
  value: IndustryVertical | 'all';
  label: string;
}[] = [
  { value: 'all', label: 'All Industries' },
  { value: 'marketing_creative', label: 'Marketing & Creative' },
  { value: 'dev_ai_automation', label: 'Software, Dev & AI' },
  { value: 'msp_it', label: 'MSP & IT Services' },
  { value: 'accounting_cfo', label: 'Accounting & CFO' },
];

function ScopeShieldMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        width="36"
        height="36"
        rx="9"
        fill="var(--brand-accent)"
        fillOpacity="0.14"
      />
      <path
        d="M18 6.5L27.5 10.2V17.4C27.5 23.1 23.4 27.9 18 29.5C12.6 27.9 8.5 23.1 8.5 17.4V10.2L18 6.5Z"
        stroke="var(--brand-accent)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect
        x="14.5"
        y="16.5"
        width="7"
        height="5.5"
        rx="1.5"
        fill="var(--brand-accent)"
      />
      <path
        d="M15.75 16.5V14.75C15.75 13.5 16.75 12.5 18 12.5C19.25 12.5 20.25 13.5 20.25 14.75V16.5"
        stroke="var(--brand-accent)"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    state,
    chainStatus,
    verticalFilter,
    setVerticalFilter,
    setActiveRole,
    toggleTheme,
    toasts,
    dismissToast,
    addToast,
  } = useApp();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

  const roleMenuRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        roleMenuRef.current &&
        !roleMenuRef.current.contains(event.target as Node)
      ) {
        setRoleMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setRoleMenuOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const workspace = state?.workspace;
  const activeRole: UserRole = workspace?.active_role ?? 'owner';
  const activeRoleMeta = ROLE_META[activeRole];
  const isDark = (workspace?.theme ?? 'dark') === 'dark';

  const isChainValid = chainStatus ? chainStatus.isValid : true;
  const blockCount = chainStatus?.totalBlocks ?? state?.auditLogs.length ?? 0;

  const activeNav =
    NAV_ITEMS.find((item) =>
      item.matchPrefix
        ? location.pathname.startsWith(item.matchPrefix)
        : item.to === location.pathname,
    ) ?? NAV_ITEMS[0];

  const handleRoleSelect = (role: UserRole) => {
    setActiveRole(role);
    setRoleMenuOpen(false);
    addToast({
      title: `Active role switched to ${ROLE_META[role].label}`,
      variant: 'info',
    });
  };

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-surface)] text-[var(--text-primary)]">
      {/* Top Brand + Nav */}
      <div className="flex flex-col min-h-0 flex-1">
        <div
          className={`flex h-16 items-center border-b border-[var(--border-subtle)] ${
            collapsed ? 'justify-center px-3' : 'justify-between px-4'
          }`}
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)] rounded-lg"
          >
            <ScopeShieldMark className="h-8 w-8 shrink-0" />
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] truncate">
                  ScopeShield
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {workspace?.agency_name ?? 'Aegis Digital Partners'}
                </div>
              </div>
            )}
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="hidden lg:flex justify-center pt-3">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isMatched = item.matchPrefix
              ? location.pathname.startsWith(item.matchPrefix)
              : location.pathname === item.to;

            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={`group flex items-center rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                  collapsed
                    ? 'justify-center px-2 py-2.5'
                    : 'gap-3 px-3 py-2.5'
                } ${
                  isMatched
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                    isMatched
                      ? 'text-[var(--brand-accent)]'
                      : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom Industry Filter Card */}
      <div className="border-t border-[var(--border-subtle)] p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px] font-mono font-semibold text-[var(--text-primary)] hover:border-[var(--brand-accent)] transition-colors cursor-pointer"
              title={`Industry filter: ${
                VERTICAL_OPTIONS.find((v) => v.value === verticalFilter)?.label
              }`}
              aria-label="Expand sidebar to change industry filter"
            >
              {verticalFilter === 'all'
                ? 'ALL'
                : verticalFilter.slice(0, 3).toUpperCase()}
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <label
              htmlFor="industry-filter-select"
              className="block text-[11px] font-medium text-[var(--text-muted)] mb-1.5"
            >
              Industry Filter
            </label>
            <select
              id="industry-filter-select"
              value={verticalFilter}
              onChange={(e) =>
                setVerticalFilter(e.target.value as IndustryVertical | 'all')
              }
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] cursor-pointer"
            >
              {VERTICAL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 z-30 border-r border-[var(--border-subtle)] transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full border-r border-[var(--border-subtle)] shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 z-20 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-150 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-[260px]'
        }`}
      >
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 h-16 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
          <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6">
            {/* Left: Mobile Trigger & Active Route Title */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {activeNav.label}
                </span>
                <span
                  aria-hidden="true"
                  className="hidden sm:inline text-[var(--text-muted)]"
                >
                  /
                </span>
                <span className="hidden sm:inline text-xs text-[var(--text-muted)] truncate">
                  {workspace?.agency_name ?? 'Aegis Digital Partners'}
                </span>
              </div>
            </div>

            {/* Right: Utility Controls */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Live Chain Integrity Pill */}
              <Link
                to="/audit-vault"
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-1.5 text-[11px] font-mono font-medium tracking-tight transition-colors whitespace-nowrap shrink-0 ${
                  isChainValid
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                }`}
                title="View SHA-256 Compliance Audit Vault"
              >
                {isChainValid ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {isChainValid
                    ? `VERIFIED • ${blockCount} BLOCKS`
                    : 'TAMPER DETECTED'}
                </span>
              </Link>

              {/* 5-Role Switcher Dropdown */}
              <div className="relative" ref={roleMenuRef}>
                <button
                  type="button"
                  onClick={() => setRoleMenuOpen((open) => !open)}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 sm:px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  aria-haspopup="listbox"
                  aria-expanded={roleMenuOpen}
                >
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${activeRoleMeta.dotClass}`}
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">
                    {activeRoleMeta.label}
                  </span>
                  <span className="md:hidden">{activeRoleMeta.shortLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </button>

                {roleMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Switch active workspace role"
                    className="absolute right-0 mt-2 w-56 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-xl z-40"
                  >
                    <div className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                      Active Persona (RBAC Preview)
                    </div>
                    {(Object.keys(ROLE_META) as UserRole[]).map((role) => {
                      const meta = ROLE_META[role];
                      const selected = role === activeRole;
                      return (
                        <button
                          key={role}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => handleRoleSelect(role)}
                          className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                              aria-hidden="true"
                            />
                            <span>{meta.label}</span>
                          </span>
                          {selected && (
                            <Check className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0 cursor-pointer"
                aria-label={
                  isDark
                    ? 'Switch to Audit-Ready Light Mode'
                    : 'Switch to Executive Dark Mode'
                }
                title={
                  isDark
                    ? 'Switch to Audit-Ready Light Mode'
                    : 'Switch to Executive Dark Mode'
                }
              >
                {isDark ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              {/* Quick CTA */}
              <button
                type="button"
                onClick={() => navigate('/creep-detector')}
                style={{ backgroundColor: 'var(--brand-accent)' }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 sm:px-4 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radar className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Scan Scope Creep</span>
                <span className="sm:hidden">Scan</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast Notification Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-lg"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {toast.title}
                </div>
                {toast.description && (
                  <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {toast.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

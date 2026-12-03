import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createChainedAuditEvent,
  verifyAuditChain,
} from '../services/cryptoService';
import {
  exportWorkspaceJson,
  importWorkspaceJson,
  loadWorkspace,
  resetWorkspace,
  saveWorkspace,
} from '../services/dataService';
import type {
  AuditEvent,
  AuditEventInput,
  ChainVerificationResult,
  ChangeOrder,
  IndustryVertical,
  Project,
  ToastMessage,
  UserRole,
  WebhookEndpoint,
  WorkspaceConfig,
  WorkspaceState,
} from '../types';

export interface AppContextValue {
  state: WorkspaceState | null;
  isLoading: boolean;
  chainStatus: ChainVerificationResult | null;
  verticalFilter: IndustryVertical | 'all';
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  setActiveRole: (role: UserRole) => void;
  toggleTheme: () => void;
  updateWorkspaceConfig: (patch: Partial<WorkspaceConfig>) => void;
  setVerticalFilter: (filter: IndustryVertical | 'all') => void;
  appendAuditEvent: (input: AuditEventInput) => Promise<AuditEvent | null>;
  addProject: (project: Project) => void;
  updateProject: (projectId: string, patch: Partial<Project>) => void;
  deleteProject: (projectId: string) => void;
  addChangeOrder: (co: ChangeOrder) => void;
  updateChangeOrder: (coId: string, patch: Partial<ChangeOrder>) => void;
  updateWebhooks: (webhooks: WebhookEndpoint[]) => void;
  runChainVerification: () => Promise<ChainVerificationResult | null>;
  tamperAuditEventForDemo: (eventId: string, mutatedSummary: string) => void;
  restoreAuditChainIntegrity: () => Promise<void>;
  resetDemoData: () => Promise<void>;
  exportJson: () => string;
  importJson: (raw: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [chainStatus, setChainStatus] =
    useState<ChainVerificationResult | null>(null);
  const [verticalFilter, setVerticalFilter] = useState<
    IndustryVertical | 'all'
  >('all');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const stateRef = useRef<WorkspaceState | null>(null);
  stateRef.current = state;

  // Keeps original pre-tamper summaries so restoreAuditChainIntegrity can restore exact hashes.
  const preTamperSummariesRef = useRef<Map<string, string>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    [],
  );

  const commitState = useCallback(
    (updater: (prev: WorkspaceState) => WorkspaceState) => {
      setState((prev) => {
        if (!prev) {
          return prev;
        }
        const next = updater(prev);
        stateRef.current = next;
        void saveWorkspace(next);
        return next;
      });
    },
    [],
  );

  // Hydrate initial workspace on mount
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    loadWorkspace()
      .then((loaded) => {
        if (!active) return;
        stateRef.current = loaded;
        setState(loaded);
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Sync theme attribute and brand accent CSS custom property
  useEffect(() => {
    if (!state?.workspace) return;
    const { theme, accent_color } = state.workspace;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.setProperty(
      '--brand-accent',
      accent_color || '#6366F1',
    );
  }, [state?.workspace]);

  // Continuously verify SHA-256 hash chain whenever auditLogs change
  useEffect(() => {
    if (!state) return;
    let active = true;
    verifyAuditChain(state.auditLogs).then((result) => {
      if (active) {
        setChainStatus(result);
      }
    });
    return () => {
      active = false;
    };
  }, [state?.auditLogs]);

  const setActiveRole = useCallback(
    (role: UserRole) => {
      commitState((prev) => ({
        ...prev,
        workspace: {
          ...prev.workspace,
          active_role: role,
        },
      }));
    },
    [commitState],
  );

  const toggleTheme = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      workspace: {
        ...prev.workspace,
        theme: prev.workspace.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  }, [commitState]);

  const updateWorkspaceConfig = useCallback(
    (patch: Partial<WorkspaceConfig>) => {
      commitState((prev) => ({
        ...prev,
        workspace: {
          ...prev.workspace,
          ...patch,
        },
      }));
    },
    [commitState],
  );

  const appendAuditEvent = useCallback(
    async (input: AuditEventInput): Promise<AuditEvent | null> => {
      const current = stateRef.current;
      if (!current) return null;

      const chained = await createChainedAuditEvent(input, current.auditLogs);
      commitState((prev) => ({
        ...prev,
        auditLogs: [...prev.auditLogs, chained],
      }));
      return chained;
    },
    [commitState],
  );

  const addProject = useCallback(
    (project: Project) => {
      commitState((prev) => ({
        ...prev,
        projects: [project, ...prev.projects],
      }));
    },
    [commitState],
  );

  const updateProject = useCallback(
    (projectId: string, patch: Partial<Project>) => {
      commitState((prev) => ({
        ...prev,
        projects: prev.projects.map((proj) =>
          proj.id === projectId ? { ...proj, ...patch } : proj,
        ),
      }));
    },
    [commitState],
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      commitState((prev) => ({
        ...prev,
        projects: prev.projects.filter((proj) => proj.id !== projectId),
        changeOrders: prev.changeOrders.filter(
          (co) => co.project_id !== projectId,
        ),
      }));
    },
    [commitState],
  );

  const addChangeOrder = useCallback(
    (co: ChangeOrder) => {
      commitState((prev) => ({
        ...prev,
        changeOrders: [co, ...prev.changeOrders],
      }));
    },
    [commitState],
  );

  const updateChangeOrder = useCallback(
    (coId: string, patch: Partial<ChangeOrder>) => {
      commitState((prev) => ({
        ...prev,
        changeOrders: prev.changeOrders.map((co) =>
          co.id === coId ? { ...co, ...patch } : co,
        ),
      }));
    },
    [commitState],
  );

  const updateWebhooks = useCallback(
    (webhooks: WebhookEndpoint[]) => {
      commitState((prev) => ({
        ...prev,
        webhooks,
      }));
    },
    [commitState],
  );

  const runChainVerification =
    useCallback(async (): Promise<ChainVerificationResult | null> => {
      const current = stateRef.current;
      if (!current) return null;
      const result = await verifyAuditChain(current.auditLogs);
      setChainStatus(result);
      return result;
    }, []);

  const tamperAuditEventForDemo = useCallback(
    (eventId: string, mutatedSummary: string) => {
      commitState((prev) => ({
        ...prev,
        auditLogs: prev.auditLogs.map((log) => {
          if (log.id !== eventId) return log;
          if (!preTamperSummariesRef.current.has(eventId)) {
            preTamperSummariesRef.current.set(eventId, log.summary);
          }
          return {
            ...log,
            summary: mutatedSummary,
          };
        }),
      }));
    },
    [commitState],
  );

  const restoreAuditChainIntegrity = useCallback(async () => {
    const current = stateRef.current;
    if (!current) return;

    if (preTamperSummariesRef.current.size > 0) {
      const restoredLogs = current.auditLogs.map((log) => {
        const originalSummary = preTamperSummariesRef.current.get(log.id);
        return originalSummary !== undefined
          ? { ...log, summary: originalSummary }
          : log;
      });
      const check = await verifyAuditChain(restoredLogs);
      if (check.isValid) {
        preTamperSummariesRef.current.clear();
        commitState((prev) => ({
          ...prev,
          auditLogs: restoredLogs,
        }));
        return;
      }
    }

    // Fallback: deterministically re-chain all blocks if session reloaded while tampered
    const rebuilt: AuditEvent[] = [];
    for (const log of current.auditLogs) {
      const chained = await createChainedAuditEvent(
        {
          id: log.id,
          workspace_id: log.workspace_id,
          project_id: log.project_id,
          source: log.source,
          actor_name: log.actor_name,
          actor_email: log.actor_email,
          actor_role: log.actor_role,
          actor_ip: log.actor_ip,
          event_type: log.event_type,
          summary: log.summary,
          entity_before: log.entity_before,
          entity_after: log.entity_after,
          created_at_utc: log.created_at_utc,
        },
        rebuilt,
      );
      rebuilt.push(chained);
    }

    preTamperSummariesRef.current.clear();
    commitState((prev) => ({
      ...prev,
      auditLogs: rebuilt,
    }));
  }, [commitState]);

  const resetDemoData = useCallback(async () => {
    preTamperSummariesRef.current.clear();
    const fresh = await resetWorkspace();
    stateRef.current = fresh;
    setState(fresh);
    addToast({
      title: 'Workspace reset to verified seed state',
      description: 'All 4 verticals and 10 SHA-256 audit blocks restored.',
      variant: 'success',
    });
  }, [addToast]);

  const exportJson = useCallback((): string => {
    if (!stateRef.current) return '{}';
    return exportWorkspaceJson(stateRef.current);
  }, []);

  const importJson = useCallback(
    async (raw: string): Promise<void> => {
      const imported = await importWorkspaceJson(raw);
      preTamperSummariesRef.current.clear();
      stateRef.current = imported;
      setState(imported);
      addToast({
        title: 'Workspace imported',
        description: `Loaded ${imported.projects.length} projects and ${imported.auditLogs.length} audit blocks.`,
        variant: 'success',
      });
    },
    [addToast],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      isLoading,
      chainStatus,
      verticalFilter,
      toasts,
      addToast,
      dismissToast,
      setActiveRole,
      toggleTheme,
      updateWorkspaceConfig,
      setVerticalFilter,
      appendAuditEvent,
      addProject,
      updateProject,
      deleteProject,
      addChangeOrder,
      updateChangeOrder,
      updateWebhooks,
      runChainVerification,
      tamperAuditEventForDemo,
      restoreAuditChainIntegrity,
      resetDemoData,
      exportJson,
      importJson,
    }),
    [
      state,
      isLoading,
      chainStatus,
      verticalFilter,
      toasts,
      addToast,
      dismissToast,
      setActiveRole,
      toggleTheme,
      updateWorkspaceConfig,
      setVerticalFilter,
      appendAuditEvent,
      addProject,
      updateProject,
      deleteProject,
      addChangeOrder,
      updateChangeOrder,
      updateWebhooks,
      runChainVerification,
      tamperAuditEventForDemo,
      restoreAuditChainIntegrity,
      resetDemoData,
      exportJson,
      importJson,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return ctx;
}

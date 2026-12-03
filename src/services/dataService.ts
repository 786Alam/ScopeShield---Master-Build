import { buildInitialSeedState } from '../data/seedData';
import type { WorkspaceState } from '../types';

export const STORAGE_KEY = 'scopeshield_workspace_v1';

const REQUIRED_KEYS: (keyof WorkspaceState)[] = [
  'workspace',
  'projects',
  'changeOrders',
  'auditLogs',
  'webhooks',
  'templates',
];

function isValidWorkspaceState(candidate: unknown): candidate is WorkspaceState {
  if (!candidate || typeof candidate !== 'object') {
    return false;
  }

  const record = candidate as Record<string, unknown>;
  for (const key of REQUIRED_KEYS) {
    if (!(key in record)) {
      return false;
    }
  }

  if (
    !record.workspace ||
    typeof record.workspace !== 'object' ||
    !Array.isArray(record.projects) ||
    !Array.isArray(record.changeOrders) ||
    !Array.isArray(record.auditLogs) ||
    !Array.isArray(record.webhooks) ||
    !Array.isArray(record.templates)
  ) {
    return false;
  }

  return true;
}

export async function loadWorkspace(): Promise<WorkspaceState> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidWorkspaceState(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Corrupted storage falls back cleanly to freshly seeded state.
  }

  const seeded = await buildInitialSeedState();
  await saveWorkspace(seeded);
  return seeded;
}

export async function saveWorkspace(state: WorkspaceState): Promise<void> {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export async function resetWorkspace(): Promise<WorkspaceState> {
  const seeded = await buildInitialSeedState();
  await saveWorkspace(seeded);
  return seeded;
}

export function exportWorkspaceJson(state: WorkspaceState): string {
  return JSON.stringify(state, null, 2);
}

export async function importWorkspaceJson(
  jsonString: string,
): Promise<WorkspaceState> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Invalid JSON syntax in workspace import file.');
  }

  if (!isValidWorkspaceState(parsed)) {
    throw new Error(
      'Workspace JSON is missing required keys (workspace, projects, changeOrders, auditLogs, webhooks, templates).',
    );
  }

  await saveWorkspace(parsed);
  return parsed;
}

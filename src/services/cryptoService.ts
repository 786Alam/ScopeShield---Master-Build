import type {
  AuditEvent,
  AuditEventInput,
  ChainVerificationResult,
} from '../types';

export const GENESIS_HASH = '0'.repeat(64);

export type HashableAuditPayload = Pick<
  AuditEvent,
  | 'block_index'
  | 'workspace_id'
  | 'project_id'
  | 'source'
  | 'actor_name'
  | 'actor_email'
  | 'actor_role'
  | 'actor_ip'
  | 'event_type'
  | 'summary'
  | 'entity_before'
  | 'entity_after'
  | 'prev_hash'
  | 'created_at_utc'
>;

function normalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map(normalizeValue);
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = normalizeValue(record[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalizePayload(event: HashableAuditPayload): string {
  const orderedPayload: HashableAuditPayload = {
    block_index: event.block_index,
    workspace_id: event.workspace_id,
    project_id: event.project_id ?? null,
    source: event.source,
    actor_name: event.actor_name,
    actor_email: event.actor_email,
    actor_role: event.actor_role,
    actor_ip: event.actor_ip,
    event_type: event.event_type,
    summary: event.summary,
    entity_before: event.entity_before
      ? (normalizeValue(event.entity_before) as Record<string, unknown>)
      : null,
    entity_after: event.entity_after
      ? (normalizeValue(event.entity_after) as Record<string, unknown>)
      : null,
    prev_hash: event.prev_hash,
    created_at_utc: event.created_at_utc,
  };

  return JSON.stringify(orderedPayload);
}

export async function computeEventHash(
  eventPayload: HashableAuditPayload,
): Promise<string> {
  const canonical = canonicalizePayload(eventPayload);
  const encoder = new TextEncoder();
  const data = encoder.encode(canonical);
  const subtle =
    typeof window !== 'undefined' && window.crypto?.subtle
      ? window.crypto.subtle
      : globalThis.crypto.subtle;

  const hashBuffer = await subtle.digest('SHA-256', data);
  const hashBytes = new Uint8Array(hashBuffer);
  return Array.from(hashBytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function generateAuditEventId(blockIndex: number): string {
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(16).slice(2, 10);
  return `evt_${String(blockIndex).padStart(4, '0')}_${randomSuffix}`;
}

export async function createChainedAuditEvent(
  input: AuditEventInput,
  existingLogs: AuditEvent[],
): Promise<AuditEvent> {
  const block_index = existingLogs.length + 1;
  const prev_hash =
    existingLogs.length > 0
      ? existingLogs[existingLogs.length - 1].event_hash
      : GENESIS_HASH;
  const created_at_utc = input.created_at_utc ?? new Date().toISOString();
  const id = input.id ?? generateAuditEventId(block_index);

  const payload: HashableAuditPayload = {
    block_index,
    workspace_id: input.workspace_id,
    project_id: input.project_id ?? null,
    source: input.source,
    actor_name: input.actor_name,
    actor_email: input.actor_email,
    actor_role: input.actor_role,
    actor_ip: input.actor_ip,
    event_type: input.event_type,
    summary: input.summary,
    entity_before: input.entity_before ?? null,
    entity_after: input.entity_after ?? null,
    prev_hash,
    created_at_utc,
  };

  const event_hash = await computeEventHash(payload);

  return {
    id,
    ...payload,
    event_hash,
  };
}

export async function verifyAuditChain(
  logs: AuditEvent[],
): Promise<ChainVerificationResult> {
  const verifiedAt = new Date().toISOString();

  if (logs.length === 0) {
    return {
      isValid: true,
      totalBlocks: 0,
      brokenBlockIndex: null,
      brokenEventId: null,
      verifiedAt,
    };
  }

  let expectedPrevHash = GENESIS_HASH;

  for (let i = 0; i < logs.length; i += 1) {
    const current = logs[i];

    if (current.prev_hash !== expectedPrevHash) {
      return {
        isValid: false,
        totalBlocks: logs.length,
        brokenBlockIndex: current.block_index,
        brokenEventId: current.id,
        verifiedAt,
      };
    }

    const recomputedHash = await computeEventHash({
      block_index: current.block_index,
      workspace_id: current.workspace_id,
      project_id: current.project_id,
      source: current.source,
      actor_name: current.actor_name,
      actor_email: current.actor_email,
      actor_role: current.actor_role,
      actor_ip: current.actor_ip,
      event_type: current.event_type,
      summary: current.summary,
      entity_before: current.entity_before,
      entity_after: current.entity_after,
      prev_hash: current.prev_hash,
      created_at_utc: current.created_at_utc,
    });

    if (recomputedHash !== current.event_hash) {
      return {
        isValid: false,
        totalBlocks: logs.length,
        brokenBlockIndex: current.block_index,
        brokenEventId: current.id,
        verifiedAt,
      };
    }

    expectedPrevHash = current.event_hash;
  }

  return {
    isValid: true,
    totalBlocks: logs.length,
    brokenBlockIndex: null,
    brokenEventId: null,
    verifiedAt,
  };
}

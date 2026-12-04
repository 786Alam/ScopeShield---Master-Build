export type IndustryVertical =
  | 'marketing_creative'
  | 'dev_ai_automation'
  | 'msp_it'
  | 'accounting_cfo';

export type BillingModel =
  | 'fixed_milestone'
  | 'retainer_sla'
  | 'advisory_hourly';

export type UserRole =
  | 'owner'
  | 'pm'
  | 'contractor'
  | 'client'
  | 'auditor';

export type CreepClassification =
  | 'IN_SCOPE'
  | 'GRAY_AREA'
  | 'OUT_OF_SCOPE';

export type ChangeOrderStatus =
  | 'DETECTED'
  | 'DRAFTED'
  | 'SENT_TO_CLIENT'
  | 'APPROVED'
  | 'DECLINED'
  | 'BILLED_AND_LOGGED';

export type AuditSource =
  | 'INTERNAL_APP'
  | 'CLIENT_PORTAL'
  | 'WEBHOOK_N8N'
  | 'WEBHOOK_SLACK'
  | 'WEBHOOK_CRM';

export type EvidencePackPreset =
  | 'chargeback_dispute'
  | 'uat_scope_signoff'
  | 'external_auditor_compliance';

export type AiProvider =
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'claude'
  | 'deepseek';

export interface AiConfig {
  provider: AiProvider;
  model: string;
  byok_api_key: string;
  scrub_pii_before_llm: boolean;
}

export interface WorkspaceConfig {
  id: string;
  agency_name: string;
  logo_url: string;
  accent_color: string;
  default_currency: string;
  retention_days: 90 | 730 | 2555;
  theme: 'dark' | 'light';
  active_role: UserRole;
  ai_config?: AiConfig;
}

export interface ScopeItem {
  id: string;
  project_id: string;
  category: 'deliverable' | 'exclusion' | 'sla_boundary';
  title: string;
  description: string;
  unit_label: string;
  limit_count: number;
  used_count: number;
  status: 'active' | 'completed' | 'at_risk' | 'exceeded';
}

export interface SowRiskFinding {
  clause_ref: string;
  severity: 'high' | 'medium' | 'low';
  issue: string;
  suggested_rewrite: string;
}

export interface Project {
  id: string;
  workspace_id: string;
  client_name: string;
  client_contact_name: string;
  client_contact_email: string;
  title: string;
  vertical: IndustryVertical;
  billing_model: BillingModel;
  status: 'draft' | 'locked' | 'completed' | 'disputed';
  base_value: number;
  overage_rate: number;
  overage_unit: string;
  current_version: string;
  locked_at: string | null;
  portal_token: string;
  last_risk_score: number | null;
  scope_items: ScopeItem[];
}

export interface ChangeOrderSignedMetadata {
  ip_address: string;
  user_agent: string;
  sow_version: string;
}

export interface ChangeOrder {
  id: string;
  code: string;
  project_id: string;
  title: string;
  source_channel: 'email' | 'slack' | 'ticket' | 'meeting_note' | 'whatsapp';
  raw_request_text: string;
  ai_classification: CreepClassification;
  ai_confidence: number;
  cited_clause: string;
  ai_reasoning: string;
  client_message_draft: string;
  price_delta: number;
  timeline_delta_days: number;
  status: ChangeOrderStatus;
  created_at: string;
  signed_at: string | null;
  signed_by_name: string | null;
  signed_metadata: ChangeOrderSignedMetadata | null;
}

export interface AuditEvent {
  id: string;
  block_index: number;
  workspace_id: string;
  project_id: string | null;
  source: AuditSource;
  actor_name: string;
  actor_email: string;
  actor_role: UserRole | 'system';
  actor_ip: string;
  event_type: string;
  summary: string;
  entity_before: Record<string, unknown> | null;
  entity_after: Record<string, unknown> | null;
  prev_hash: string;
  event_hash: string;
  created_at_utc: string;
}

export type AuditEventInput = Omit<
  AuditEvent,
  'id' | 'block_index' | 'prev_hash' | 'event_hash' | 'created_at_utc'
> & {
  id?: string;
  created_at_utc?: string;
};

export interface WebhookEndpoint {
  id: string;
  name: string;
  provider: 'n8n' | 'make' | 'slack' | 'gohighlevel' | 'custom';
  target_url: string;
  subscribed_events: string[];
  signing_secret: string;
  is_active: boolean;
  last_triggered_at: string | null;
}

export interface ScopeTemplate {
  id: string;
  name: string;
  vertical: IndustryVertical;
  billing_model: BillingModel;
  default_overage_rate: number;
  default_overage_unit: string;
  items: Omit<ScopeItem, 'id' | 'project_id' | 'used_count' | 'status'>[];
}

export interface ChainVerificationResult {
  isValid: boolean;
  totalBlocks: number;
  brokenBlockIndex: number | null;
  brokenEventId: string | null;
  verifiedAt: string;
}

export interface WorkspaceState {
  workspace: WorkspaceConfig;
  projects: Project[];
  changeOrders: ChangeOrder[];
  auditLogs: AuditEvent[];
  webhooks: WebhookEndpoint[];
  templates: ScopeTemplate[];
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

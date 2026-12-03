import { createChainedAuditEvent } from '../services/cryptoService';
import type {
  AuditEvent,
  AuditEventInput,
  ChangeOrder,
  Project,
  ScopeTemplate,
  WebhookEndpoint,
  WorkspaceConfig,
  WorkspaceState,
} from '../types';

const WORKSPACE_ID = 'ws_aegis_001';

const DEFAULT_WORKSPACE: WorkspaceConfig = {
  id: WORKSPACE_ID,
  agency_name: 'Aegis Digital Partners',
  logo_url: '',
  accent_color: '#6366F1',
  default_currency: 'USD',
  retention_days: 730,
  theme: 'dark',
  active_role: 'owner',
};

const SEED_TEMPLATES: ScopeTemplate[] = [
  {
    id: 'tpl_marketing_01',
    name: 'Performance Creative & Paid Social Retainer',
    vertical: 'marketing_creative',
    billing_model: 'retainer_sla',
    default_overage_rate: 150,
    default_overage_unit: 'extra revision',
    items: [
      {
        category: 'deliverable',
        title: 'Monthly Paid Social Ad Concepts & Static Variants',
        description:
          'Up to 12 net-new ad creatives formatted for Meta and TikTok placements with 2 structured revision rounds included.',
        unit_label: 'revision rounds',
        limit_count: 5,
      },
      {
        category: 'deliverable',
        title: 'Short-Form UGC Video Cutdowns',
        description:
          'Editing, captions, and hook testing variants produced from client-supplied raw footage.',
        unit_label: 'video assets',
        limit_count: 6,
      },
      {
        category: 'sla_boundary',
        title: 'Bi-Weekly Attribution & Creative Performance Review',
        description:
          'Two 45-minute strategy reviews per billing cycle covering ROAS, CPA, and creative fatigue.',
        unit_label: 'review sessions',
        limit_count: 2,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: Net-New Brand Identity or Web Redesign',
        description:
          'Full rebranding, custom illustration packs, or Shopify/Webflow theme overhauls require a separate Change Order.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: Organic Community Management & DM Support',
        description:
          'Direct inbox moderation, influencer contract negotiation, and off-hours comment moderation are excluded.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
    ],
  },
  {
    id: 'tpl_dev_ai_02',
    name: 'Autonomous AI Workflow & CRM Engineering Sprint',
    vertical: 'dev_ai_automation',
    billing_model: 'fixed_milestone',
    default_overage_rate: 185,
    default_overage_unit: 'hour',
    items: [
      {
        category: 'deliverable',
        title: 'Lead Enrichment & AI Qualification Pipeline',
        description:
          'Production n8n/API workflow ingesting web leads, running LLM qualification scoring, and syncing records to HubSpot.',
        unit_label: 'workflows',
        limit_count: 3,
      },
      {
        category: 'deliverable',
        title: 'CRM Bi-Directional Stage & Follow-Up Sync',
        description:
          'Automated deal creation, owner routing, and structured sequence triggers for documented CRM fields.',
        unit_label: 'integrations',
        limit_count: 2,
      },
      {
        category: 'sla_boundary',
        title: 'UAT Stabilization & Runbook Handoff Window',
        description:
          '10 business days of post-launch defect remediation limited strictly to documented acceptance criteria.',
        unit_label: 'uat cycles',
        limit_count: 2,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: Legacy On-Premise or Third-Party ERP Webhooks',
        description:
          'Custom middleware or SAP/NetSuite/Oracle ERP connectors not listed in Schedule A are explicitly excluded.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: Historical Data Cleansing Above 10,000 Rows',
        description:
          'Deduplicating legacy spreadsheets or migrating unmapped historical databases requires a scoped Change Order.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
    ],
  },
  {
    id: 'tpl_msp_it_03',
    name: 'Tier-2 Managed Cloud, Endpoint & Security SLA',
    vertical: 'msp_it',
    billing_model: 'retainer_sla',
    default_overage_rate: 225,
    default_overage_unit: 'out-of-SLA ticket',
    items: [
      {
        category: 'sla_boundary',
        title: 'Business-Hours Helpdesk & Remote Remediation Tickets',
        description:
          'Up to 40 Tier-1/Tier-2 remote tickets per month across covered workstations and Microsoft 365 tenants (Mon–Fri 8am–6pm).',
        unit_label: 'tickets',
        limit_count: 40,
      },
      {
        category: 'deliverable',
        title: 'Monthly Patch Compliance & EDR Threat Audit',
        description:
          'Automated OS/application patching, endpoint vulnerability scans, and executive compliance summary report.',
        unit_label: 'audit cycles',
        limit_count: 1,
      },
      {
        category: 'deliverable',
        title: 'Identity & Access Provisioning (Onboarding/Offboarding)',
        description:
          'Standard SSO, MFA, and device policy provisioning for up to 8 employee changes per month.',
        unit_label: 'seat changes',
        limit_count: 8,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: After-Hours Hardware & Firewall Migrations',
        description:
          'Weekend physical cutovers, office moves, rack re-cabling, and emergency after-hours firewall replacements are billed separately.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: Third-Party Line-of-Business Software Dev',
        description:
          'Custom EHR scripting, database tuning, or vendor API software development are excluded from managed SLA coverage.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
    ],
  },
  {
    id: 'tpl_accounting_04',
    name: 'Fractional CFO & Multi-Entity Monthly Close',
    vertical: 'accounting_cfo',
    billing_model: 'advisory_hourly',
    default_overage_rate: 275,
    default_overage_unit: 'hour',
    items: [
      {
        category: 'deliverable',
        title: 'Monthly GAAP Close & Consolidated Financial Package',
        description:
          'Bank/credit reconciliations, accrual entries, and consolidated P&L, Balance Sheet, and Cash Flow for up to 3 entities.',
        unit_label: 'entities',
        limit_count: 3,
      },
      {
        category: 'deliverable',
        title: '13-Week Rolling Cash Flow & Board Forecast',
        description:
          'Monthly variance commentary, runway scenario model, and board-ready KPI presentation deck.',
        unit_label: 'forecast updates',
        limit_count: 1,
      },
      {
        category: 'sla_boundary',
        title: 'Executive Advisory & Controller Office Hours',
        description:
          'Up to 10 hours of partner-level financial advisory, lender review, and leadership calls per month.',
        unit_label: 'advisory hours',
        limit_count: 10,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: Additional Legal Entities & Prior-Year Restatements',
        description:
          'Adding a 4th subsidiary, historical catch-up bookkeeping, or multi-state amended tax returns require a Change Order.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
      {
        category: 'exclusion',
        title: 'Out-of-Scope: External Audit Representation & M&A Due Diligence',
        description:
          'Dedicated CPA audit defense rooms, quality-of-earnings workpapers, and acquisition modeling are excluded.',
        unit_label: 'exclusion',
        limit_count: 0,
      },
    ],
  },
];

const SEED_PROJECTS: Project[] = [
  {
    id: 'proj_apex_001',
    workspace_id: WORKSPACE_ID,
    client_name: 'Apex Fit Labs',
    client_contact_name: 'Hannah Brooks',
    client_contact_email: 'hannah@apexfitlabs.com',
    title: 'Q4 Paid Social Creative & Performance Retainer',
    vertical: 'marketing_creative',
    billing_model: 'retainer_sla',
    status: 'locked',
    base_value: 6500,
    overage_rate: 150,
    overage_unit: 'extra revision',
    current_version: 'v1.1',
    locked_at: '2026-11-04T15:30:00.000Z',
    portal_token: 'apex-fit-demo-token',
    last_risk_score: 18,
    scope_items: [
      {
        id: 'si_apex_1',
        project_id: 'proj_apex_001',
        category: 'deliverable',
        title: 'Paid Social Ads — Monthly Creative Revision Cap',
        description:
          'Includes 5 consolidated creative revision rounds across Meta & TikTok paid social campaigns.',
        unit_label: 'revisions',
        limit_count: 5,
        used_count: 4,
        status: 'at_risk',
      },
      {
        id: 'si_apex_2',
        project_id: 'proj_apex_001',
        category: 'deliverable',
        title: 'UGC Video Cutdowns & Hook Variants',
        description:
          '6 edited short-form performance video ads per month from client-provided raw creator footage.',
        unit_label: 'videos',
        limit_count: 6,
        used_count: 5,
        status: 'active',
      },
      {
        id: 'si_apex_3',
        project_id: 'proj_apex_001',
        category: 'sla_boundary',
        title: 'Bi-Weekly Creative Performance Reviews',
        description:
          'Two scheduled 45-minute strategy reviews covering ROAS, thumbstop rate, and spend pacing.',
        unit_label: 'reviews',
        limit_count: 2,
        used_count: 1,
        status: 'active',
      },
      {
        id: 'si_apex_4',
        project_id: 'proj_apex_001',
        category: 'exclusion',
        title: 'Exclusion: Custom Landing Page Development & Shopify Theme Edits',
        description:
          'Net-new CRO landing pages, custom Liquid code, and funnel rebuilds are excluded from creative retainer.',
        unit_label: 'exclusion',
        limit_count: 0,
        used_count: 0,
        status: 'active',
      },
    ],
  },
  {
    id: 'proj_vanguard_002',
    workspace_id: WORKSPACE_ID,
    client_name: 'Vanguard Logistics',
    client_contact_name: 'Marcus Delgado',
    client_contact_email: 'mdelgado@vanguardlogistics.io',
    title: 'Autonomous Lead-Gen & CRM Workflow Build',
    vertical: 'dev_ai_automation',
    billing_model: 'fixed_milestone',
    status: 'locked',
    base_value: 18000,
    overage_rate: 185,
    overage_unit: 'hour',
    current_version: 'v1.0',
    locked_at: '2026-11-10T18:00:00.000Z',
    portal_token: 'vanguard-demo-token',
    last_risk_score: 22,
    scope_items: [
      {
        id: 'si_van_1',
        project_id: 'proj_vanguard_002',
        category: 'deliverable',
        title: 'AI Inbound Lead Qualification & Scoring Engine',
        description:
          'Automated enrichment pipeline with structured LLM scoring and SLA routing rules for freight quotes.',
        unit_label: 'workflows',
        limit_count: 3,
        used_count: 2,
        status: 'active',
      },
      {
        id: 'si_van_2',
        project_id: 'proj_vanguard_002',
        category: 'deliverable',
        title: 'HubSpot Bi-Directional Deal & Sequence Sync',
        description:
          'Webhook-driven sync between web quote forms, HubSpot deal pipelines, and Slack sales alerts.',
        unit_label: 'integrations',
        limit_count: 2,
        used_count: 2,
        status: 'completed',
      },
      {
        id: 'si_van_3',
        project_id: 'proj_vanguard_002',
        category: 'sla_boundary',
        title: 'UAT Stabilization & Error-Handling Signoff',
        description:
          'Two structured UAT verification cycles with documented retry handling and runbook delivery.',
        unit_label: 'uat cycles',
        limit_count: 2,
        used_count: 1,
        status: 'active',
      },
      {
        id: 'si_van_4',
        project_id: 'proj_vanguard_002',
        category: 'exclusion',
        title: 'Exclusion: Third-Party ERP Webhooks (SAP / NetSuite / Oracle)',
        description:
          'Any custom connectors, credentialed VPN bridges, or real-time ERP inventory webhooks are explicitly excluded.',
        unit_label: 'exclusion',
        limit_count: 0,
        used_count: 0,
        status: 'active',
      },
    ],
  },
  {
    id: 'proj_meridian_003',
    workspace_id: WORKSPACE_ID,
    client_name: 'Meridian Health Group',
    client_contact_name: 'Dr. Priya Nair',
    client_contact_email: 'pnair@meridianhealthgroup.org',
    title: 'Tier-2 Managed Cloud & Security SLA',
    vertical: 'msp_it',
    billing_model: 'retainer_sla',
    status: 'locked',
    base_value: 9200,
    overage_rate: 225,
    overage_unit: 'out-of-SLA ticket',
    current_version: 'v1.0',
    locked_at: '2026-11-01T14:00:00.000Z',
    portal_token: 'meridian-health-demo-token',
    last_risk_score: 14,
    scope_items: [
      {
        id: 'si_mer_1',
        project_id: 'proj_meridian_003',
        category: 'sla_boundary',
        title: 'Monthly Tier-2 Remote Helpdesk & Cloud Ticket Cap',
        description:
          '40 covered tickets per calendar month during standard clinical business hours (Mon–Fri 8am–6pm EST).',
        unit_label: 'tickets',
        limit_count: 40,
        used_count: 34,
        status: 'at_risk',
      },
      {
        id: 'si_mer_2',
        project_id: 'proj_meridian_003',
        category: 'deliverable',
        title: 'HIPAA Endpoint Patching & EDR Threat Monitoring',
        description:
          '24/7 automated threat telemetry across 65 clinical workstations plus monthly compliance attestation.',
        unit_label: 'audit cycles',
        limit_count: 1,
        used_count: 1,
        status: 'completed',
      },
      {
        id: 'si_mer_3',
        project_id: 'proj_meridian_003',
        category: 'sla_boundary',
        title: 'Staff Onboarding & Role-Based Identity Provisioning',
        description:
          'Provisioning and de-provisioning up to 8 clinical staff identities in Entra ID per billing cycle.',
        unit_label: 'seat changes',
        limit_count: 8,
        used_count: 5,
        status: 'active',
      },
      {
        id: 'si_mer_4',
        project_id: 'proj_meridian_003',
        category: 'exclusion',
        title: 'Exclusion: Weekend On-Site Hardware & Firewall Migrations',
        description:
          'Physical network cutovers, branch office firewall replacements, and weekend on-site dispatches require a Change Order.',
        unit_label: 'exclusion',
        limit_count: 0,
        used_count: 0,
        status: 'active',
      },
    ],
  },
  {
    id: 'proj_harborview_004',
    workspace_id: WORKSPACE_ID,
    client_name: 'Harborview Holdings',
    client_contact_name: 'Daniel Sterling',
    client_contact_email: 'dsterling@harborviewholdings.com',
    title: 'Multi-Entity Monthly Close & Tax Advisory',
    vertical: 'accounting_cfo',
    billing_model: 'advisory_hourly',
    status: 'draft',
    base_value: 4800,
    overage_rate: 275,
    overage_unit: 'hour',
    current_version: 'v0.9',
    locked_at: null,
    portal_token: 'harborview-demo-token',
    last_risk_score: null,
    scope_items: [
      {
        id: 'si_har_1',
        project_id: 'proj_harborview_004',
        category: 'deliverable',
        title: 'Consolidated Monthly Close (3 Covered Operating Entities)',
        description:
          'Full accrual close, intercompany eliminations, and consolidated financial reporting for 3 named LLCs.',
        unit_label: 'entities',
        limit_count: 3,
        used_count: 3,
        status: 'active',
      },
      {
        id: 'si_har_2',
        project_id: 'proj_harborview_004',
        category: 'sla_boundary',
        title: 'Fractional CFO Advisory & Lender Forecast Calls',
        description:
          'Up to 10 hours per month of partner-level cash flow strategy, covenant tracking, and Q&A.',
        unit_label: 'hours',
        limit_count: 10,
        used_count: 6,
        status: 'active',
      },
      {
        id: 'si_har_3',
        project_id: 'proj_harborview_004',
        category: 'exclusion',
        title: 'Exclusion: Additional Subsidiaries & Special Q4 Tax Filings',
        description:
          'Onboarding a 4th holding entity or preparing special state/federal Q4 tax filings outside the 3-entity roster is out of scope.',
        unit_label: 'exclusion',
        limit_count: 0,
        used_count: 0,
        status: 'active',
      },
    ],
  },
];

const SEED_CHANGE_ORDERS: ChangeOrder[] = [
  {
    id: 'co_1042',
    code: 'CO-1042',
    project_id: 'proj_apex_001',
    title: 'Black Friday Landing Page Refresh & 3 Extra Ad Variants',
    source_channel: 'slack',
    raw_request_text:
      'Hey team, can you also redesign our Black Friday hero landing page in Shopify and spin up 3 extra static ad rounds before Friday?',
    ai_classification: 'OUT_OF_SCOPE',
    ai_confidence: 96,
    cited_clause:
      'Exclusion: Custom Landing Page Development & Shopify Theme Edits (SOW v1.1)',
    ai_reasoning:
      'Shopify theme edits and landing page builds are explicitly excluded from the Paid Social Creative Retainer, and 3 extra rounds exceed the monthly 5-revision ceiling.',
    client_message_draft:
      'Hi Hannah — we would love to support the Black Friday push. Because Shopify landing page edits and additional revision rounds sit outside SOW v1.1, we have prepared Change Order CO-1042 (+$1,450, +3 days) for fast approval.',
    price_delta: 1450,
    timeline_delta_days: 3,
    status: 'APPROVED',
    created_at: '2026-11-18T14:22:00.000Z',
    signed_at: '2026-11-18T17:45:12.000Z',
    signed_by_name: 'Hannah Brooks',
    signed_metadata: {
      ip_address: '172.58.142.84',
      user_agent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/537.36 Chrome/130.0.0.0',
      sow_version: 'v1.1',
    },
  },
  {
    id: 'co_1043',
    code: 'CO-1043',
    project_id: 'proj_vanguard_002',
    title: 'Custom SAP ERP Real-Time Inventory Webhook Connector',
    source_channel: 'email',
    raw_request_text:
      'Before we sign off UAT, our ops director wants the AI lead workflow to query SAP ERP inventory webhooks directly and push freight rates back into SAP.',
    ai_classification: 'OUT_OF_SCOPE',
    ai_confidence: 98,
    cited_clause:
      'Exclusion: Third-Party ERP Webhooks (SAP / NetSuite / Oracle) (SOW v1.0)',
    ai_reasoning:
      'SOW v1.0 explicitly excludes third-party ERP webhooks and limits CRM sync strictly to HubSpot. Building an authenticated SAP connector requires 16 engineering hours at $185/hr.',
    client_message_draft:
      'Hi Marcus — happy to scope the SAP ERP webhook bridge alongside the HubSpot launch. Since third-party ERP webhooks are excluded under SOW v1.0, I sent CO-1043 (+$2,960, +5 business days) via your Client Portal for review.',
    price_delta: 2960,
    timeline_delta_days: 5,
    status: 'SENT_TO_CLIENT',
    created_at: '2026-11-26T16:10:00.000Z',
    signed_at: null,
    signed_by_name: null,
    signed_metadata: null,
  },
  {
    id: 'co_1044',
    code: 'CO-1044',
    project_id: 'proj_meridian_003',
    title: 'Weekend Satellite Office Firewall Replacement & Cutover',
    source_channel: 'ticket',
    raw_request_text:
      'Urgent ticket: Clinic #2 is replacing its Fortinet firewall this Saturday morning and needs an engineer on-site for 4 hours to migrate VPN tunnels.',
    ai_classification: 'OUT_OF_SCOPE',
    ai_confidence: 95,
    cited_clause:
      'Exclusion: Weekend On-Site Hardware & Firewall Migrations (SOW v1.0)',
    ai_reasoning:
      'Managed SLA covers business-hours remote remediation only. Saturday on-site firewall migration triggers out-of-SLA billing (4 units x $225).',
    client_message_draft:
      'Hi Dr. Nair — we can assign our senior network engineer for Saturday morning cutover. Because weekend on-site firewall migrations fall outside the Tier-2 Remote SLA, CO-1044 (+$900, +1 day) is queued for confirmation.',
    price_delta: 900,
    timeline_delta_days: 1,
    status: 'DETECTED',
    created_at: '2026-11-29T19:05:00.000Z',
    signed_at: null,
    signed_by_name: null,
    signed_metadata: null,
  },
  {
    id: 'co_1045',
    code: 'CO-1045',
    project_id: 'proj_harborview_004',
    title: '4th Subsidiary Entity Onboarding & Q4 Tax Filing Package',
    source_channel: 'meeting_note',
    raw_request_text:
      'During the CFO check-in, Daniel requested adding Harborview Coastal LLC (4th entity) into December close plus preparing its standalone Q4 estimated tax package.',
    ai_classification: 'OUT_OF_SCOPE',
    ai_confidence: 93,
    cited_clause:
      'Exclusion: Additional Subsidiaries & Special Q4 Tax Filings (Draft SOW v0.9)',
    ai_reasoning:
      'The engagement covers 3 named entities; adding a 4th entity and standalone Q4 tax filings requires 4 additional partner/controller hours at $275/hr.',
    client_message_draft:
      'Hi Daniel — we can fold Harborview Coastal LLC into Q4 reporting right away. I drafted CO-1045 (+$1,100, +2 days) to reflect the 4th entity close and standalone tax package.',
    price_delta: 1100,
    timeline_delta_days: 2,
    status: 'DRAFTED',
    created_at: '2026-12-01T15:40:00.000Z',
    signed_at: null,
    signed_by_name: null,
    signed_metadata: null,
  },
];

const SEED_WEBHOOKS: WebhookEndpoint[] = [
  {
    id: 'wh_n8n_001',
    name: 'n8n Workflow Engine',
    provider: 'n8n',
    target_url: 'https://automations.aegisdigital.io/webhook/scopeshield-events',
    subscribed_events: [
      'SOW_LOCKED',
      'CHANGE_ORDER_APPROVED',
      'DEPLOYMENT_SIGNOFF',
    ],
    signing_secret: 'whsec_n8n_aegis_9f38b21c4e70',
    is_active: true,
    last_triggered_at: '2026-11-24T20:15:00.000Z',
  },
  {
    id: 'wh_slack_002',
    name: 'Slack #scope-alerts',
    provider: 'slack',
    target_url: 'https://hooks.slack.com/services/T04AEGIS/B09SHIELD/xK9mP2vQ',
    subscribed_events: [
      'CREEP_DETECTED',
      'SCOPE_BURN_WARNING',
      'CHANGE_ORDER_SENT',
    ],
    signing_secret: 'whsec_slk_aegis_4d12a89f0c31',
    is_active: true,
    last_triggered_at: '2026-11-29T19:06:12.000Z',
  },
  {
    id: 'wh_ghl_003',
    name: 'GoHighLevel CRM Sync',
    provider: 'gohighlevel',
    target_url: 'https://services.leadconnectorhq.com/hooks/aegis/scopeshield-co',
    subscribed_events: ['CHANGE_ORDER_APPROVED', 'CHANGE_ORDER_BILLED'],
    signing_secret: 'whsec_ghl_aegis_7c54e02a1b68',
    is_active: true,
    last_triggered_at: '2026-11-18T17:46:00.000Z',
  },
];

const SEED_AUDIT_INPUTS: AuditEventInput[] = [
  {
    id: 'evt_0001_genesis',
    workspace_id: WORKSPACE_ID,
    project_id: null,
    source: 'INTERNAL_APP',
    actor_name: 'Elena Vance',
    actor_email: 'elena@aegisdigital.io',
    actor_role: 'owner',
    actor_ip: '198.51.100.14',
    event_type: 'WORKSPACE_INITIALIZED',
    summary:
      'Initialized ScopeShield compliance ledger for Aegis Digital Partners (730-day retention policy).',
    entity_before: null,
    entity_after: {
      agency_name: 'Aegis Digital Partners',
      retention_days: 730,
      default_currency: 'USD',
    },
    created_at_utc: '2026-11-01T13:15:00.000Z',
  },
  {
    id: 'evt_0002_meridian_lock',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_meridian_003',
    source: 'INTERNAL_APP',
    actor_name: 'Elena Vance',
    actor_email: 'elena@aegisdigital.io',
    actor_role: 'owner',
    actor_ip: '198.51.100.14',
    event_type: 'SOW_LOCKED',
    summary:
      'Locked Meridian Health Group SOW v1.0 ($9,200/mo Tier-2 Managed Cloud & Security SLA, 40-ticket cap).',
    entity_before: { status: 'draft', current_version: 'v0.9' },
    entity_after: { status: 'locked', current_version: 'v1.0', base_value: 9200 },
    created_at_utc: '2026-11-01T14:00:00.000Z',
  },
  {
    id: 'evt_0003_apex_lock',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_apex_001',
    source: 'INTERNAL_APP',
    actor_name: 'Jordan Mercer',
    actor_email: 'jordan@aegisdigital.io',
    actor_role: 'pm',
    actor_ip: '198.51.100.28',
    event_type: 'SOW_LOCKED',
    summary:
      'Locked Apex Fit Labs SOW v1.1 ($6,500/mo Paid Social Creative Retainer, 5-revision ceiling).',
    entity_before: { status: 'draft', current_version: 'v1.0' },
    entity_after: { status: 'locked', current_version: 'v1.1', base_value: 6500 },
    created_at_utc: '2026-11-04T15:30:00.000Z',
  },
  {
    id: 'evt_0004_vanguard_lock',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_vanguard_002',
    source: 'INTERNAL_APP',
    actor_name: 'Elena Vance',
    actor_email: 'elena@aegisdigital.io',
    actor_role: 'owner',
    actor_ip: '198.51.100.14',
    event_type: 'SOW_LOCKED',
    summary:
      'Locked Vanguard Logistics SOW v1.0 ($18,000 Autonomous Lead-Gen & CRM Workflow Build, ERP webhooks excluded).',
    entity_before: { status: 'draft', current_version: 'v0.9' },
    entity_after: { status: 'locked', current_version: 'v1.0', base_value: 18000 },
    created_at_utc: '2026-11-10T18:00:00.000Z',
  },
  {
    id: 'evt_0005_apex_burn',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_apex_001',
    source: 'INTERNAL_APP',
    actor_name: 'Jordan Mercer',
    actor_email: 'jordan@aegisdigital.io',
    actor_role: 'pm',
    actor_ip: '198.51.100.28',
    event_type: 'SCOPE_USAGE_INCREMENTED',
    summary:
      'Incremented Apex Fit Labs Paid Social Ads revision usage to 4/5 (80% burn threshold warning triggered).',
    entity_before: { used_count: 3, status: 'active' },
    entity_after: { used_count: 4, limit_count: 5, status: 'at_risk' },
    created_at_utc: '2026-11-15T11:42:00.000Z',
  },
  {
    id: 'evt_0006_co1042_created',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_apex_001',
    source: 'INTERNAL_APP',
    actor_name: 'Jordan Mercer',
    actor_email: 'jordan@aegisdigital.io',
    actor_role: 'pm',
    actor_ip: '198.51.100.28',
    event_type: 'CHANGE_ORDER_SENT',
    summary:
      'Issued CO-1042 (+$1,450) to Apex Fit Labs for Black Friday Shopify landing page refresh & 3 extra ad variants.',
    entity_before: { status: 'DRAFTED' },
    entity_after: { code: 'CO-1042', price_delta: 1450, status: 'SENT_TO_CLIENT' },
    created_at_utc: '2026-11-18T14:25:00.000Z',
  },
  {
    id: 'evt_0007_co1042_signed',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_apex_001',
    source: 'CLIENT_PORTAL',
    actor_name: 'Hannah Brooks',
    actor_email: 'hannah@apexfitlabs.com',
    actor_role: 'client',
    actor_ip: '172.58.142.84',
    event_type: 'CHANGE_ORDER_APPROVED',
    summary:
      'Client e-signed CO-1042 (+$1,450, +3 days) via ScopeShield Client Portal under SOW v1.1.',
    entity_before: { status: 'SENT_TO_CLIENT', signed_at: null },
    entity_after: {
      code: 'CO-1042',
      status: 'APPROVED',
      signed_by_name: 'Hannah Brooks',
      sow_version: 'v1.1',
    },
    created_at_utc: '2026-11-18T17:45:12.000Z',
  },
  {
    id: 'evt_0008_n8n_deploy',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_vanguard_002',
    source: 'WEBHOOK_N8N',
    actor_name: 'n8n Workflow Engine',
    actor_email: 'webhooks@aegisdigital.io',
    actor_role: 'system',
    actor_ip: '34.117.88.210',
    event_type: 'DEPLOYMENT_SIGNOFF',
    summary:
      'Inbound n8n webhook logged HubSpot Bi-Directional Deal & Sequence Sync production deployment (2/2 integrations complete).',
    entity_before: { used_count: 1, status: 'active' },
    entity_after: {
      used_count: 2,
      status: 'completed',
      pipeline_run_id: 'n8n_run_88412',
    },
    created_at_utc: '2026-11-24T20:15:00.000Z',
  },
  {
    id: 'evt_0009_co1043_sent',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_vanguard_002',
    source: 'INTERNAL_APP',
    actor_name: 'Elena Vance',
    actor_email: 'elena@aegisdigital.io',
    actor_role: 'owner',
    actor_ip: '198.51.100.14',
    event_type: 'CHANGE_ORDER_SENT',
    summary:
      'Issued CO-1043 (+$2,960, +5 days) to Vanguard Logistics for excluded SAP ERP real-time inventory webhook.',
    entity_before: { status: 'DRAFTED' },
    entity_after: {
      code: 'CO-1043',
      price_delta: 2960,
      status: 'SENT_TO_CLIENT',
    },
    created_at_utc: '2026-11-26T16:12:00.000Z',
  },
  {
    id: 'evt_0010_slack_ticket',
    workspace_id: WORKSPACE_ID,
    project_id: 'proj_meridian_003',
    source: 'WEBHOOK_SLACK',
    actor_name: 'Slack #scope-alerts',
    actor_email: 'slack-bot@aegisdigital.io',
    actor_role: 'system',
    actor_ip: '54.230.41.92',
    event_type: 'CREEP_DETECTED',
    summary:
      'Inbound Slack capture flagged out-of-SLA weekend firewall migration request on Meridian Health Group (CO-1044, +$900).',
    entity_before: null,
    entity_after: {
      code: 'CO-1044',
      classification: 'OUT_OF_SCOPE',
      price_delta: 900,
      tickets_used: 34,
      tickets_limit: 40,
    },
    created_at_utc: '2026-11-29T19:06:12.000Z',
  },
];

export async function buildInitialSeedState(): Promise<WorkspaceState> {
  const auditLogs: AuditEvent[] = [];

  for (const input of SEED_AUDIT_INPUTS) {
    const chainedEvent = await createChainedAuditEvent(input, auditLogs);
    auditLogs.push(chainedEvent);
  }

  return {
    workspace: { ...DEFAULT_WORKSPACE },
    projects: SEED_PROJECTS.map((project) => ({
      ...project,
      scope_items: project.scope_items.map((item) => ({ ...item })),
    })),
    changeOrders: SEED_CHANGE_ORDERS.map((co) => ({
      ...co,
      signed_metadata: co.signed_metadata ? { ...co.signed_metadata } : null,
    })),
    auditLogs,
    webhooks: SEED_WEBHOOKS.map((wh) => ({
      ...wh,
      subscribed_events: [...wh.subscribed_events],
    })),
    templates: SEED_TEMPLATES.map((tpl) => ({
      ...tpl,
      items: tpl.items.map((item) => ({ ...item })),
    })),
  };
}

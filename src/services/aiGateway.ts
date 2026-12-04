import type {
  AiConfig,
  ChangeOrder,
  CreepClassification,
  IndustryVertical,
  Project,
  SowRiskFinding,
  WorkspaceConfig,
} from '../types';

export interface AiTelemetryMeta {
  provider: string;
  model: string;
  engine: 'llm' | 'local_fallback';
  latencyMs: number;
  cached: boolean;
  piiScrubbed: boolean;
  fallbackReason?: string;
}

export interface SowScanResult {
  risk_score: number;
  summary: string;
  findings: SowRiskFinding[];
  missing_exclusions: { title: string; description: string }[];
  meta: AiTelemetryMeta;
}

export interface CreepDetectionResult {
  classification: CreepClassification;
  confidence: number;
  cited_clause: string;
  reasoning: string;
  suggested_title: string;
  estimated_extra_units: number;
  suggested_price_delta: number;
  suggested_timeline_days: number;
  client_message_draft: string;
  meta: AiTelemetryMeta;
}

const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'gemini',
  model: 'gemini-2.5-flash',
  byok_api_key: '',
  scrub_pii_before_llm: false,
};

const scanCache = new Map<string, SowScanResult>();

function readSafeAiConfig(workspace?: WorkspaceConfig): AiConfig {
  const raw = workspace?.ai_config;
  if (!raw) return { ...DEFAULT_AI_CONFIG };
  return {
    provider: raw.provider || 'gemini',
    model: raw.model || 'gemini-2.5-flash',
    byok_api_key: raw.byok_api_key || '',
    scrub_pii_before_llm: Boolean(raw.scrub_pii_before_llm),
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scrubPiiText(text: string, project: Project): string {
  let output = text;
  const pairs: [string, string][] = [
    [project.client_contact_email, '[CLIENT_EMAIL]'],
    [project.client_contact_name, '[CLIENT_CONTACT]'],
    [project.client_name, '[CLIENT_COMPANY]'],
  ];

  for (const [secret, token] of pairs) {
    if (secret && secret.trim().length > 1) {
      output = output.replace(new RegExp(escapeRegExp(secret), 'gi'), token);
    }
  }
  return output;
}

function rehydratePiiText(text: string, project: Project): string {
  return text
    .replace(/\[CLIENT_COMPANY\]/g, project.client_name)
    .replace(/\[CLIENT_CONTACT\]/g, project.client_contact_name)
    .replace(/\[CLIENT_EMAIL\]/g, project.client_contact_email);
}

async function computeCacheKey(project: Project): Promise<string> {
  const payload = `${project.vertical}|${project.billing_model}|${JSON.stringify(project.scope_items)}`;
  const bytes = new TextEncoder().encode(payload);
  const subtle =
    typeof window !== 'undefined' && window.crypto?.subtle
      ? window.crypto.subtle
      : globalThis.crypto.subtle;
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const INDUSTRY_RECOMMENDED_EXCLUSIONS: Record<
  IndustryVertical,
  { title: string; description: string; keywords: string[] }[]
> = {
  marketing_creative: [
    {
      title: 'Out-of-Scope: Net-New Landing Page & Storefront Code Changes',
      description:
        'Custom Shopify/Webflow theme engineering, checkout customization, and net-new CRO landing page builds require a signed Change Order.',
      keywords: ['landing', 'shopify', 'webflow', 'theme', 'redesign'],
    },
    {
      title: 'Out-of-Scope: Rush Turnarounds Under 24 Business Hours',
      description:
        'Unscheduled same-day or weekend creative sprints incur an expedited overage fee outside standard SLA turnaround windows.',
      keywords: ['rush', 'weekend', '24', 'expedited', 'same-day'],
    },
    {
      title: 'Out-of-Scope: Paid Media Ad Spend & Third-Party Licensing',
      description:
        'Direct platform ad budgets, paid stock music/video buyouts, and creator usage-rights renewals are billed directly to the client.',
      keywords: ['spend', 'licensing', 'stock', 'creator', 'influencer'],
    },
  ],
  dev_ai_automation: [
    {
      title: 'Out-of-Scope: Third-Party ERP & Legacy On-Premise Webhooks',
      description:
        'Custom SAP, NetSuite, Oracle, or VPN-gated ERP connectors not listed in Schedule A require a separate engineering Change Order.',
      keywords: ['erp', 'sap', 'netsuite', 'oracle', 'legacy'],
    },
    {
      title: 'Out-of-Scope: Unscoped Messaging Channels & Extra Bot Branches',
      description:
        'Adding net-new channels (WhatsApp, SMS, Voice IVR) or additional multi-agent decision trees outside documented specs is excluded.',
      keywords: ['whatsapp', 'bot', 'sms', 'voice', 'channel'],
    },
    {
      title: 'Out-of-Scope: Post-UAT Feature Additions & Data Cleansing',
      description:
        'Changes requested after UAT sign-off and cleansing unmapped historical datasets exceeding 10,000 rows are billed at the hourly overage rate.',
      keywords: ['cleansing', 'historical', 'post-uat', 'migration', 'rows'],
    },
  ],
  msp_it: [
    {
      title: 'Out-of-Scope: After-Hours & Weekend On-Site Hardware Cutovers',
      description:
        'Physical office moves, weekend firewall replacements, rack re-cabling, and emergency after-hours dispatches are billed outside the remote SLA.',
      keywords: ['weekend', 'firewall', 'on-site', 'hardware', 'after-hours'],
    },
    {
      title: 'Out-of-Scope: New Branch Office Network Buildouts',
      description:
        'Standing up net-new clinic/office subnets, ISP circuit coordination, and multi-site SD-WAN deployments require a scoped project Change Order.',
      keywords: ['branch', 'office', 'subnet', 'sd-wan', 'buildout'],
    },
    {
      title: 'Out-of-Scope: Custom Line-of-Business Software Development',
      description:
        'Bespoke EHR/ERP scripting, custom API development, and vendor application bug fixes are excluded from Tier-2 managed IT support.',
      keywords: ['ehr', 'scripting', 'software', 'vendor', 'api'],
    },
  ],
  accounting_cfo: [
    {
      title: 'Out-of-Scope: Additional Legal Entities & Subsidiary Onboarding',
      description:
        'Adding any subsidiary LLC/Corp beyond the named entities in this SOW triggers a mandatory scope expansion and monthly fee adjustment.',
      keywords: ['entity', 'entities', 'subsidiary', 'llc', 'holding'],
    },
    {
      title: 'Out-of-Scope: Fundraising Pitch Models & M&A Due Diligence',
      description:
        'Bespoke investor datarooms, Series A/B valuation models, and quality-of-earnings due diligence workpapers are billed at advisory overage rates.',
      keywords: ['investor', 'pitch', 'fundraising', 'due diligence', 'm&a'],
    },
    {
      title: 'Out-of-Scope: Prior-Year Restatements & Tax Audit Representation',
      description:
        'Catch-up bookkeeping for prior fiscal years, multi-state amended filings, and IRS/state audit defense require a separate engagement addendum.',
      keywords: ['restatement', 'prior-year', 'audit', 'amended', 'irs'],
    },
  ],
};

function runLocalSowAmbiguityAnalyzer(
  project: Project,
  startedAt: number,
  fallbackReason: string,
): SowScanResult {
  const findings: SowRiskFinding[] = [];
  const deliverables = project.scope_items.filter(
    (item) => item.category !== 'exclusion',
  );
  const exclusions = project.scope_items.filter(
    (item) => item.category === 'exclusion',
  );

  // Check for vague language or loose caps in deliverables
  const vaguePattern =
    /\b(various|etc\.?|as needed|unlimited|ongoing|support|ad-hoc|flexible|general|standard)\b/i;

  for (const item of deliverables) {
    if (vaguePattern.test(`${item.title} ${item.description}`)) {
      findings.push({
        clause_ref: item.title,
        severity: 'high',
        issue:
          'Contains open-ended phrasing that clients frequently interpret as unlimited work without overage approval.',
        suggested_rewrite: `${item.description.replace(/\.$/, '')}. Strictly capped at ${item.limit_count} ${item.unit_label} per billing cycle; any additional requests require a signed Change Order at $${project.overage_rate}/${project.overage_unit}.`,
      });
    } else if (item.description.trim().length < 75) {
      findings.push({
        clause_ref: item.title,
        severity: 'medium',
        issue:
          'Deliverable description lacks explicit acceptance criteria and turnaround cutoff boundaries.',
        suggested_rewrite: `${item.description.replace(/\.$/, '')}. Deliverable is limited to ${item.limit_count} ${item.unit_label} with consolidated written client feedback required within 3 business days; additional iterations bill at $${project.overage_rate}/${project.overage_unit}.`,
      });
    }
  }

  // Check if explicit exclusions are sparse
  if (exclusions.length < 2) {
    findings.push({
      clause_ref: 'Schedule B — Explicit Exclusions',
      severity: 'high',
      issue: `Only ${exclusions.length} explicit exclusion clause is defined. Ambiguous non-covered requests are the #1 driver of B2B scope disputes.`,
      suggested_rewrite:
        'Enumerate at least 2–3 explicit out-of-scope categories specific to this industry and stipulate that unitemized work requires written Change Order approval prior to execution.',
    });
  }

  // Check draft lock & revision/entity governance
  if (project.status === 'draft') {
    findings.push({
      clause_ref: `Overage & Change Control (${project.current_version})`,
      severity: 'medium',
      issue:
        'Draft SOW does not yet include a cryptographic baseline lock timestamp or explicit response-window cutoff for client approvals.',
      suggested_rewrite: `Work outside the ${deliverables.length} itemized deliverables bills at $${project.overage_rate}/${project.overage_unit} via a pre-approved ScopeShield Change Order before production begins.`,
    });
  }

  if (findings.length === 0 && deliverables.length > 0) {
    const primary = deliverables[0];
    findings.push({
      clause_ref: primary.title,
      severity: 'low',
      issue:
        'Cap is quantified, but adding an explicit rollover forfeiture clause prevents unused quota disputes at month-end.',
      suggested_rewrite: `${primary.description.replace(/\.$/, '')}. Unused ${primary.unit_label} do not roll over across billing cycles; overages bill at $${project.overage_rate}/${project.overage_unit}.`,
    });
  }

  const exclusionCorpus = exclusions
    .map((e) => `${e.title} ${e.description}`.toLowerCase())
    .join(' ');

  const recommended = INDUSTRY_RECOMMENDED_EXCLUSIONS[project.vertical] ?? [];
  const missingExclusions = recommended
    .filter(
      (candidate) =>
        !candidate.keywords.some((kw) => exclusionCorpus.includes(kw)),
    )
    .slice(0, 3)
    .map(({ title, description }) => ({ title, description }));

  const highCount = findings.filter((f) => f.severity === 'high').length;
  const medCount = findings.filter((f) => f.severity === 'medium').length;
  const rawScore =
    18 +
    highCount * 22 +
    medCount * 11 +
    missingExclusions.length * 8 +
    (project.status === 'draft' ? 9 : 0);
  const riskScore = Math.max(12, Math.min(92, rawScore));

  return {
    risk_score: riskScore,
    summary:
      riskScore >= 65
        ? `High ambiguity exposure detected across ${findings.length} clauses and ${missingExclusions.length} missing industry exclusions. Tighten vague limits before locking ${project.current_version}.`
        : riskScore >= 35
          ? `Moderate dispute exposure identified (${findings.length} reviewable clauses). Adding ${missingExclusions.length} targeted exclusion(s) will harden billing boundaries.`
          : `Low overall ambiguity risk. Baseline clauses are well-bounded with ${exclusions.length} explicit exclusions and a clear $${project.overage_rate}/${project.overage_unit} overage rate.`,
    findings,
    missing_exclusions: missingExclusions,
    meta: {
      provider: 'local_clause_engine',
      model: 'Local Clause Engine',
      engine: 'local_fallback',
      latencyMs: Math.max(12, Date.now() - startedAt),
      cached: false,
      piiScrubbed: false,
      fallbackReason,
    },
  };
}

function runLocalCreepAnalyzer(
  project: Project,
  rawRequest: string,
  sourceChannel: ChangeOrder['source_channel'],
  startedAt: number,
  fallbackReason: string,
): CreepDetectionResult {
  const normalized = rawRequest.toLowerCase();
  const exclusions = project.scope_items.filter(
    (item) => item.category === 'exclusion',
  );
  const deliverables = project.scope_items.filter(
    (item) => item.category !== 'exclusion',
  );

  const stopWords = new Set([
    'about',
    'above',
    'after',
    'could',
    'extra',
    'their',
    'there',
    'these',
    'those',
    'which',
    'would',
    'scope',
    'exclusion',
    'project',
    'client',
    'please',
    'before',
    'month',
    'covered',
    'requires',
    'signed',
    'change',
    'order',
  ]);

  const extractTerms = (text: string): string[] =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 4 && !stopWords.has(word));

  // 1. Score match against explicit exclusions
  let bestExclusion = exclusions[0] ?? null;
  let bestExclusionHits = 0;
  for (const exc of exclusions) {
    const terms = extractTerms(`${exc.title} ${exc.description}`);
    const hits = terms.filter((t) => normalized.includes(t)).length;
    if (hits > bestExclusionHits) {
      bestExclusionHits = hits;
      bestExclusion = exc;
    }
  }

  // 2. Score match against explicit deliverables/SLAs
  let bestDeliverable = deliverables[0] ?? null;
  let bestDeliverableHits = 0;
  for (const del of deliverables) {
    const terms = extractTerms(`${del.title} ${del.description}`);
    const hits = terms.filter((t) => normalized.includes(t)).length;
    if (hits > bestDeliverableHits) {
      bestDeliverableHits = hits;
      bestDeliverable = del;
    }
  }

  const strongOutSignals = [
    'sap',
    'erp',
    'netsuite',
    'oracle',
    'whatsapp',
    'landing page',
    'redesign',
    'shopify',
    'weekend',
    'midnight',
    'saturday',
    'sunday',
    'firewall',
    'on-site',
    'onsite',
    'branch',
    '4th',
    'fourth',
    'new entity',
    'llc',
    'investor',
    'pitch model',
    'unbudgeted',
    'additional',
    'net-new',
    'extra',
    'also add',
    'custom',
    'urgent',
  ];
  const outSignalMatches = strongOutSignals.filter((sig) =>
    normalized.includes(sig),
  );

  const inScopeSignals = [
    'status update',
    'scheduled review',
    'bi-weekly',
    'minor typo',
    'fix bug',
    'existing',
    'included',
  ];
  const inSignalMatches = inScopeSignals.filter((sig) =>
    normalized.includes(sig),
  );

  let classification: CreepClassification = 'OUT_OF_SCOPE';
  let confidence = 91;
  let citedClause = bestExclusion
    ? `${bestExclusion.title} (${project.current_version})`
    : `Baseline Scope Schedule (${project.current_version})`;
  let reasoning = '';

  const atRiskOrFullDeliverable = deliverables.find(
    (d) => d.limit_count > 0 && d.used_count / d.limit_count >= 0.8,
  );

  if (bestExclusionHits >= 1 || outSignalMatches.length >= 2) {
    classification = 'OUT_OF_SCOPE';
    confidence = Math.min(98, 88 + bestExclusionHits * 3 + outSignalMatches.length * 2);
    citedClause = bestExclusion
      ? `${bestExclusion.title} (${project.current_version})`
      : `${project.title} — Unlisted Deliverable Boundary (${project.current_version})`;
    reasoning = `The ${sourceChannel.replace('_', ' ')} request introduces net-new requirements (${outSignalMatches
      .slice(0, 3)
      .join(', ') || 'unitemized scope'}) that conflict with ${citedClause}. Executing this work without a signed Change Order would absorb unbilled agency capacity outside the $${project.base_value.toLocaleString()} baseline.`;
  } else if (
    inSignalMatches.length >= 1 &&
    outSignalMatches.length === 0 &&
    !atRiskOrFullDeliverable
  ) {
    classification = 'IN_SCOPE';
    confidence = 87;
    citedClause = bestDeliverable
      ? `${bestDeliverable.title} (${bestDeliverable.used_count}/${bestDeliverable.limit_count} ${bestDeliverable.unit_label} used)`
      : `Baseline Deliverables (${project.current_version})`;
    reasoning = `This request aligns with covered deliverables under ${citedClause} and stays within active capacity limits. No Change Order fee is required, though usage should be logged to the Scope Guard tracker.`;
  } else {
    classification =
      atRiskOrFullDeliverable && outSignalMatches.length >= 1
        ? 'OUT_OF_SCOPE'
        : 'GRAY_AREA';
    confidence = classification === 'OUT_OF_SCOPE' ? 89 : 78;
    citedClause = atRiskOrFullDeliverable
      ? `${atRiskOrFullDeliverable.title} (${atRiskOrFullDeliverable.used_count}/${atRiskOrFullDeliverable.limit_count} ${atRiskOrFullDeliverable.unit_label})`
      : bestDeliverable
        ? `${bestDeliverable.title} (${project.current_version})`
        : `Overage Policy ($${project.overage_rate}/${project.overage_unit})`;
    reasoning = `The request borders on covered deliverables in ${citedClause}, but expands effort or timing beyond explicit acceptance bounds. Clarify acceptance limits and confirm overage approval at $${project.overage_rate}/${project.overage_unit} before starting work.`;
  }

  // Estimate extra units sensibly from numbers in prompt or vertical baseline
  const numberMatch = rawRequest.match(/\b([2-9]|1[0-6])\b/);
  let estimatedUnits =
    classification === 'IN_SCOPE'
      ? 0
      : classification === 'GRAY_AREA'
        ? 3
        : numberMatch
          ? Math.min(16, Math.max(4, Number.parseInt(numberMatch[1], 10)))
          : 6;

  if (project.vertical === 'dev_ai_automation' && classification === 'OUT_OF_SCOPE') {
    estimatedUnits = Math.max(estimatedUnits, 12);
  } else if (project.vertical === 'msp_it' && classification === 'OUT_OF_SCOPE') {
    estimatedUnits = Math.max(4, Math.min(estimatedUnits, 6));
  } else if (
    project.vertical === 'accounting_cfo' &&
    classification === 'OUT_OF_SCOPE'
  ) {
    estimatedUnits = Math.max(5, Math.min(estimatedUnits, 8));
  }

  const priceDelta =
    classification === 'IN_SCOPE'
      ? 0
      : Math.round(estimatedUnits * project.overage_rate);
  const timelineDays =
    classification === 'IN_SCOPE'
      ? 0
      : Math.max(1, Math.min(7, Math.ceil(estimatedUnits / 2)));

  // Craft clean suggested title
  let suggestedTitle = `Scope Expansion Request — ${project.client_name}`;
  if (normalized.includes('sap') || normalized.includes('erp')) {
    suggestedTitle = 'Custom SAP ERP Webhook & WhatsApp Bot Expansion';
  } else if (normalized.includes('landing') || normalized.includes('black friday')) {
    suggestedTitle = 'Black Friday Landing Page Redesigns & Extra Ad Hooks';
  } else if (normalized.includes('firewall') || normalized.includes('clinic')) {
    suggestedTitle = 'After-Hours Clinic Branch Firewall & Network Migration';
  } else if (normalized.includes('4th') || normalized.includes('investor')) {
    suggestedTitle = '4th LLC Entity Close Onboarding & Investor Pitch Model';
  } else {
    const cleanSnippet = rawRequest.trim().slice(0, 52).replace(/\s+\S*$/, '');
    suggestedTitle = `Change Order: ${cleanSnippet}`;
  }

  const firstName = project.client_contact_name.split(' ')[0] || 'there';
  const clientMessageDraft =
    classification === 'IN_SCOPE'
      ? `Hi ${firstName} — thanks for sending this over! Good news: this falls within our current ${project.current_version} agreement under "${citedClause}". We will schedule it right away and update your deliverable tracker.`
      : `Hi ${firstName} — we would love to support this for ${project.client_name}. Because this request sits outside our locked ${project.current_version} scope (${citedClause}), we put together a fast-track Change Order (${suggestedTitle}) for +$${priceDelta.toLocaleString()} (${estimatedUnits} ${project.overage_unit}s at our contracted $${project.overage_rate}/${project.overage_unit} rate, +${timelineDays} business day${timelineDays === 1 ? '' : 's'}). Once you approve it in your Client Portal, our team can kick off immediately.`;

  return {
    classification,
    confidence,
    cited_clause: citedClause,
    reasoning,
    suggested_title: suggestedTitle,
    estimated_extra_units: estimatedUnits,
    suggested_price_delta: priceDelta,
    suggested_timeline_days: timelineDays,
    client_message_draft: clientMessageDraft,
    meta: {
      provider: 'local_clause_engine',
      model: 'Local Clause Engine',
      engine: 'local_fallback',
      latencyMs: Math.max(18, Date.now() - startedAt),
      cached: false,
      piiScrubbed: false,
      fallbackReason,
    },
  };
}

export async function scanSowAmbiguity(
  project: Project,
  workspace: WorkspaceConfig,
  options?: { bypassCache?: boolean },
): Promise<SowScanResult> {
  const startedAt = Date.now();
  const aiConfig = readSafeAiConfig(workspace);
  const cacheKey = await computeCacheKey(project);

  if (!options?.bypassCache && scanCache.has(cacheKey)) {
    const cached = scanCache.get(cacheKey)!;
    return {
      ...cached,
      meta: {
        ...cached.meta,
        cached: true,
        latencyMs: 1,
      },
    };
  }

  const systemInstruction =
    'You are a senior B2B agency legal-operations and scope-protection auditor. Analyze the provided Statement of Work (SOW) for ambiguity, uncapped deliverables, missing industry exclusions, and chargeback/dispute vulnerabilities. Return strictly valid JSON matching the requested schema.';

  const rawPrompt = JSON.stringify(
    {
      client_name: project.client_name,
      client_contact: project.client_contact_name,
      engagement_title: project.title,
      industry: project.vertical,
      billing_model: project.billing_model,
      status: project.status,
      version: project.current_version,
      base_value: project.base_value,
      overage_rate: project.overage_rate,
      overage_unit: project.overage_unit,
      scope_items: project.scope_items.map((item) => ({
        category: item.category,
        title: item.title,
        description: item.description,
        unit_label: item.unit_label,
        limit_count: item.limit_count,
        used_count: item.used_count,
      })),
    },
    null,
    2,
  );

  const outboundPrompt = aiConfig.scrub_pii_before_llm
    ? scrubPiiText(rawPrompt, project)
    : rawPrompt;

  try {
    const response = await fetch('/api/ai/scan-sow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction,
        prompt: `Audit this SOW for scope-creep loopholes and missing exclusions:\n\n${outboundPrompt}`,
        aiConfig: {
          provider: aiConfig.provider,
          model: aiConfig.model,
          byok_api_key: aiConfig.byok_api_key,
        },
      }),
    });

    if (!response.ok) {
      const errBody = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(errBody.error || `AI gateway HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      data?: Partial<SowScanResult>;
      meta?: { provider?: string; model?: string; latencyMs?: number };
    };

    const parsed = payload.data;
    if (
      !parsed ||
      typeof parsed.risk_score !== 'number' ||
      !Array.isArray(parsed.findings) ||
      !Array.isArray(parsed.missing_exclusions)
    ) {
      throw new Error('Malformed JSON schema returned by AI provider.');
    }

    const hydrate = (val: string) =>
      aiConfig.scrub_pii_before_llm ? rehydratePiiText(val, project) : val;

    const normalizedResult: SowScanResult = {
      risk_score: Math.max(0, Math.min(100, Math.round(parsed.risk_score))),
      summary: hydrate(String(parsed.summary || '')),
      findings: parsed.findings.map((f) => ({
        clause_ref: hydrate(String(f.clause_ref || 'General SOW Clause')),
        severity:
          f.severity === 'high' || f.severity === 'medium' || f.severity === 'low'
            ? f.severity
            : 'medium',
        issue: hydrate(String(f.issue || '')),
        suggested_rewrite: hydrate(String(f.suggested_rewrite || '')),
      })),
      missing_exclusions: parsed.missing_exclusions.map((m) => ({
        title: hydrate(String(m.title || '')),
        description: hydrate(String(m.description || '')),
      })),
      meta: {
        provider: payload.meta?.provider || aiConfig.provider,
        model: payload.meta?.model || aiConfig.model,
        engine: 'llm',
        latencyMs: payload.meta?.latencyMs ?? Math.max(1, Date.now() - startedAt),
        cached: false,
        piiScrubbed: aiConfig.scrub_pii_before_llm,
      },
    };

    scanCache.set(cacheKey, normalizedResult);
    return normalizedResult;
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : 'Upstream AI unavailable';
    const fallback = runLocalSowAmbiguityAnalyzer(project, startedAt, reason);
    fallback.meta.piiScrubbed = aiConfig.scrub_pii_before_llm;
    scanCache.set(cacheKey, fallback);
    return fallback;
  }
}

export async function detectScopeCreep(
  project: Project,
  rawRequest: string,
  sourceChannel: ChangeOrder['source_channel'],
  workspace: WorkspaceConfig,
): Promise<CreepDetectionResult> {
  const startedAt = Date.now();
  const aiConfig = readSafeAiConfig(workspace);

  const systemInstruction =
    'You are ScopeShield AI, an expert B2B agency commercial controller. Compare an incoming client message against the locked Statement of Work (SOW), its quota burn, and its explicit exclusions. Classify strictly as IN_SCOPE, GRAY_AREA, or OUT_OF_SCOPE, cite the specific SOW clause, estimate realistic Change Order units/pricing using the contracted overage rate, and draft a warm, diplomatic, firm client response. Return strictly valid JSON.';

  const rawPrompt = JSON.stringify(
    {
      source_channel: sourceChannel,
      incoming_client_request: rawRequest,
      contract: {
        client_name: project.client_name,
        client_contact_name: project.client_contact_name,
        title: project.title,
        industry: project.vertical,
        billing_model: project.billing_model,
        version: project.current_version,
        base_value: project.base_value,
        overage_rate: project.overage_rate,
        overage_unit: project.overage_unit,
        scope_items: project.scope_items.map((item) => ({
          category: item.category,
          title: item.title,
          description: item.description,
          unit_label: item.unit_label,
          limit_count: item.limit_count,
          used_count: item.used_count,
          status: item.status,
        })),
      },
    },
    null,
    2,
  );

  const outboundPrompt = aiConfig.scrub_pii_before_llm
    ? scrubPiiText(rawPrompt, project)
    : rawPrompt;

  try {
    const response = await fetch('/api/ai/detect-creep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction,
        prompt: `Evaluate this incoming client request against the SOW:\n\n${outboundPrompt}`,
        aiConfig: {
          provider: aiConfig.provider,
          model: aiConfig.model,
          byok_api_key: aiConfig.byok_api_key,
        },
      }),
    });

    if (!response.ok) {
      const errBody = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(errBody.error || `AI gateway HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      data?: Partial<CreepDetectionResult>;
      meta?: { provider?: string; model?: string; latencyMs?: number };
    };

    const parsed = payload.data;
    if (!parsed || !parsed.classification || !parsed.reasoning) {
      throw new Error('Malformed JSON schema returned by AI provider.');
    }

    const validClass: CreepClassification =
      parsed.classification === 'IN_SCOPE' ||
      parsed.classification === 'GRAY_AREA' ||
      parsed.classification === 'OUT_OF_SCOPE'
        ? parsed.classification
        : 'GRAY_AREA';

    const hydrate = (val: string) =>
      aiConfig.scrub_pii_before_llm ? rehydratePiiText(val, project) : val;

    return {
      classification: validClass,
      confidence: Math.max(
        50,
        Math.min(100, Math.round(Number(parsed.confidence) || 88)),
      ),
      cited_clause: hydrate(String(parsed.cited_clause || 'Baseline SOW')),
      reasoning: hydrate(String(parsed.reasoning || '')),
      suggested_title: hydrate(
        String(parsed.suggested_title || `Scope Expansion — ${project.client_name}`),
      ),
      estimated_extra_units: Math.max(
        0,
        Number(parsed.estimated_extra_units) || 0,
      ),
      suggested_price_delta: Math.max(
        0,
        Math.round(Number(parsed.suggested_price_delta) || 0),
      ),
      suggested_timeline_days: Math.max(
        0,
        Math.round(Number(parsed.suggested_timeline_days) || 0),
      ),
      client_message_draft: hydrate(String(parsed.client_message_draft || '')),
      meta: {
        provider: payload.meta?.provider || aiConfig.provider,
        model: payload.meta?.model || aiConfig.model,
        engine: 'llm',
        latencyMs: payload.meta?.latencyMs ?? Math.max(1, Date.now() - startedAt),
        cached: false,
        piiScrubbed: aiConfig.scrub_pii_before_llm,
      },
    };
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : 'Upstream AI unavailable';
    const fallback = runLocalCreepAnalyzer(
      project,
      rawRequest,
      sourceChannel,
      startedAt,
      reason,
    );
    fallback.meta.piiScrubbed = aiConfig.scrub_pii_before_llm;
    return fallback;
  }
}

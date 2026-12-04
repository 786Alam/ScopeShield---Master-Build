import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

type ProviderId = 'gemini' | 'openrouter' | 'openai' | 'claude' | 'deepseek';

interface ProviderRequestConfig {
  provider: ProviderId;
  model: string;
  byok_api_key?: string;
}

const SOW_SCAN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    risk_score: {
      type: Type.INTEGER,
      description: 'Ambiguity and dispute risk score from 0 to 100 (higher = riskier).',
    },
    summary: {
      type: Type.STRING,
      description: 'Concise 2-sentence executive summary of contract ambiguity exposure.',
    },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          clause_ref: { type: Type.STRING },
          severity: { type: Type.STRING, description: 'One of high, medium, or low' },
          issue: { type: Type.STRING },
          suggested_rewrite: { type: Type.STRING },
        },
        required: ['clause_ref', 'severity', 'issue', 'suggested_rewrite'],
      },
    },
    missing_exclusions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
        },
        required: ['title', 'description'],
      },
    },
  },
  required: ['risk_score', 'summary', 'findings', 'missing_exclusions'],
};

const CREEP_DETECT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    classification: {
      type: Type.STRING,
      description: 'Must be exactly IN_SCOPE, GRAY_AREA, or OUT_OF_SCOPE.',
    },
    confidence: {
      type: Type.INTEGER,
      description: 'Confidence score from 0 to 100.',
    },
    cited_clause: {
      type: Type.STRING,
      description: 'The exact SOW deliverable, SLA limit, or exclusion clause cited.',
    },
    reasoning: {
      type: Type.STRING,
      description: 'Clear 2-3 sentence explanation tying the request to the contract clauses.',
    },
    suggested_title: {
      type: Type.STRING,
      description: 'Concise professional Change Order title.',
    },
    estimated_extra_units: {
      type: Type.NUMBER,
      description: 'Estimated additional billable units based on the contract overage unit.',
    },
    suggested_price_delta: {
      type: Type.NUMBER,
      description: 'Estimated dollar amount (USD/contract currency) for the Change Order.',
    },
    suggested_timeline_days: {
      type: Type.INTEGER,
      description: 'Estimated business days added to the schedule.',
    },
    client_message_draft: {
      type: Type.STRING,
      description: 'Polite, firm, relationship-preserving message ready to send to the client.',
    },
  },
  required: [
    'classification',
    'confidence',
    'cited_clause',
    'reasoning',
    'suggested_title',
    'estimated_extra_units',
    'suggested_price_delta',
    'suggested_timeline_days',
    'client_message_draft',
  ],
};

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

async function callGeminiStructured(
  apiKey: string,
  model: string,
  systemInstruction: string,
  prompt: string,
  schema: Record<string, unknown>,
): Promise<unknown> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: model || 'gemini-2.5-flash',
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Empty response returned from Gemini API.');
  }
  return JSON.parse(stripJsonFences(rawText));
}

async function callOpenAiCompatible(
  provider: 'openrouter' | 'openai' | 'deepseek',
  apiKey: string,
  model: string,
  systemInstruction: string,
  prompt: string,
): Promise<unknown> {
  const endpointMap: Record<'openrouter' | 'openai' | 'deepseek', string> = {
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    openai: 'https://api.openai.com/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22000);

  try {
    const res = await fetch(endpointMap[provider], {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `${systemInstruction} Return ONLY valid JSON with no markdown fences.`,
          },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`${provider} returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error(`Empty response from ${provider}`);
    }
    return JSON.parse(stripJsonFences(content));
  } finally {
    clearTimeout(timeout);
  }
}

async function callAnthropicClaude(
  apiKey: string,
  model: string,
  systemInstruction: string,
  prompt: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22000);

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: model || 'claude-3-5-sonnet-latest',
        max_tokens: 1800,
        system: `${systemInstruction} Respond strictly with raw JSON only.`,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Anthropic returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      content?: { type?: string; text?: string }[];
    };
    const textBlock = data.content?.find((c) => c.type === 'text')?.text;
    if (!textBlock) {
      throw new Error('Empty response from Anthropic API.');
    }
    return JSON.parse(stripJsonFences(textBlock));
  } finally {
    clearTimeout(timeout);
  }
}

async function executeUpstreamProvider(
  cfg: ProviderRequestConfig,
  systemInstruction: string,
  prompt: string,
  geminiSchema: Record<string, unknown>,
): Promise<{ data: unknown; provider: string; model: string }> {
  const provider = cfg.provider || 'gemini';
  const model = cfg.model || 'gemini-2.5-flash';

  if (provider === 'gemini') {
    const key =
      cfg.byok_api_key?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.API_KEY?.trim() ||
      '';
    if (!key) {
      throw new Error('GEMINI_API_KEY is not configured in server environment.');
    }
    const data = await callGeminiStructured(
      key,
      model,
      systemInstruction,
      prompt,
      geminiSchema,
    );
    return { data, provider: 'gemini', model };
  }

  const byok = cfg.byok_api_key?.trim() || '';
  if (!byok) {
    throw new Error(`No API key configured for provider ${provider}.`);
  }

  if (provider === 'claude') {
    const data = await callAnthropicClaude(byok, model, systemInstruction, prompt);
    return { data, provider: 'claude', model };
  }

  const data = await callOpenAiCompatible(
    provider,
    byok,
    model,
    systemInstruction,
    prompt,
  );
  return { data, provider, model };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/ai/scan-sow', async (req, res) => {
    const started = Date.now();
    try {
      const { prompt, systemInstruction, aiConfig } = req.body as {
        prompt?: string;
        systemInstruction?: string;
        aiConfig?: ProviderRequestConfig;
      };

      if (!prompt || !systemInstruction) {
        res.status(400).json({ error: 'Missing prompt or systemInstruction.' });
        return;
      }

      const result = await executeUpstreamProvider(
        aiConfig ?? { provider: 'gemini', model: 'gemini-2.5-flash' },
        systemInstruction,
        prompt,
        SOW_SCAN_SCHEMA,
      );

      res.json({
        data: result.data,
        meta: {
          provider: result.provider,
          model: result.model,
          latencyMs: Math.max(1, Date.now() - started),
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Upstream AI provider failed.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/detect-creep', async (req, res) => {
    const started = Date.now();
    try {
      const { prompt, systemInstruction, aiConfig } = req.body as {
        prompt?: string;
        systemInstruction?: string;
        aiConfig?: ProviderRequestConfig;
      };

      if (!prompt || !systemInstruction) {
        res.status(400).json({ error: 'Missing prompt or systemInstruction.' });
        return;
      }

      const result = await executeUpstreamProvider(
        aiConfig ?? { provider: 'gemini', model: 'gemini-2.5-flash' },
        systemInstruction,
        prompt,
        CREEP_DETECT_SCHEMA,
      );

      res.json({
        data: result.data,
        meta: {
          provider: result.provider,
          model: result.model,
          latencyMs: Math.max(1, Date.now() - started),
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Upstream AI provider failed.';
      res.status(502).json({ error: message });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ScopeShield server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start ScopeShield server:', err);
  process.exit(1);
});

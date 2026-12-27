import { Storage } from './storage.js';

const REQUEST_TIMEOUT_MS = 14000;

const PROVIDER_MODELS = {
  gemini: [
    'gemini-3.5-flash-lite',
    'gemini-helium',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite'
  ],
  groq: [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant'
  ]
};

async function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(apiKey, model, prompt, { temperature, expectJson }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const generationConfig = { temperature };
  if (expectJson) {
    generationConfig.responseMimeType = 'application/json';
  }

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${errBody.slice(0, 120)}`);
    err.status = res.status;
    err.isInvalidKey = res.status === 401 || errBody.includes('API_KEY_INVALID');
    throw err;
  }

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  // Filter out internal thinking parts so they never corrupt JSON output
  const visibleParts = parts.filter((p) => !p.thought && typeof p.text === 'string');
  const text = (visibleParts.length ? visibleParts : parts)
    .map((p) => p.text || '')
    .join('')
    .trim();

  if (!text) throw new Error('Empty response text');
  return text;
}

async function callGroq(apiKey, model, prompt, { temperature }) {
  const res = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature,
      messages: [{ role: 'user', content: prompt }]
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${errBody.slice(0, 120)}`);
    err.status = res.status;
    err.isInvalidKey = res.status === 401;
    throw err;
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Empty response text');
  return text;
}

function buildExecutionPlan(keys, routingMode) {
  const plan = [];

  if (routingMode !== 'auto' && routingMode.includes(':')) {
    const [targetProvider, targetModel] = routingMode.split(':');
    keys
      .filter((k) => k.provider === targetProvider)
      .forEach((k) => plan.push({ keyObj: k, model: targetModel, isFallback: false }));
    return plan;
  }

  let idx = 0;
  for (const keyObj of keys) {
    const models = PROVIDER_MODELS[keyObj.provider] || [];
    for (const model of models) {
      plan.push({ keyObj, model, isFallback: idx > 0 });
      idx++;
    }
  }
  return plan;
}

export function extractJSON(rawText) {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Response was not valid JSON');
  }
}

export async function callLLM(
  prompt,
  { temperature = 0.7, expectJson = false, onAttempt = null } = {}
) {
  const keys = Storage.getApiKeys();
  if (!keys.length) {
    throw new Error('No API key saved. Tap "🔑 API Keys" to add a Gemini or Groq key.');
  }

  const routingMode = Storage.getRoutingMode();
  const plan = buildExecutionPlan(keys, routingMode);
  if (!plan.length) {
    throw new Error(`No saved key matches manual mode "${routingMode}". Switch to Auto or add a matching key.`);
  }

  const badKeyIds = new Set();
  const errors = [];

  for (let i = 0; i < plan.length; i++) {
    const step = plan[i];
    if (badKeyIds.has(step.keyObj.id)) continue;

    if (typeof onAttempt === 'function') {
      onAttempt({
        model: step.model,
        label: step.keyObj.label,
        attempt: i + 1,
        total: plan.length,
        isFallback: step.isFallback
      });
    }

    try {
      const raw = step.keyObj.provider === 'groq'
        ? await callGroq(step.keyObj.key, step.model, prompt, { temperature })
        : await callGemini(step.keyObj.key, step.model, prompt, { temperature, expectJson });

      const data = expectJson ? extractJSON(raw) : raw;

      const badgeEl = document.getElementById('model-badge');
      if (badgeEl) {
        badgeEl.textContent = `${step.isFallback ? '↪ ' : ''}${step.model} • ${step.keyObj.label}`;
      }
      return { data, raw, model: step.model, label: step.keyObj.label, isFallback: step.isFallback };
    } catch (err) {
      errors.push(`${step.keyObj.label} [${step.model}] → ${err.message}`);
      if (err.isInvalidKey) {
        badKeyIds.add(step.keyObj.id);
      }
    }
  }

  throw new Error(`All routes failed:\n${errors.slice(0, 4).join('\n')}`);
}
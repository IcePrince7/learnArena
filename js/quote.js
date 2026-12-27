import { Storage } from './storage.js';
import { callLLM } from './api.js';

const QUOTE_PROMPT = `Give me ONE raw, unfiltered paragraph (4 to 6 sentences) on discipline, self-control, overcoming instant gratification, or taking action when you feel lazy.
Prefer genuine public-domain excerpts from stoic philosophy or classic psychology (Marcus Aurelius, Epictetus, Seneca, William James, Friedrich Nietzsche), OR a blunt, zero-fluff core psychological principle from a real book on discipline (clearly marked as a takeaway, not a fabricated verbatim quote).
No motivational clichés, no intro text.

Return ONLY valid JSON:
{
  "paragraph": "The raw paragraph text",
  "source": "Author — Book Title (Excerpt or Core Principle)"
}`;

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export async function loadDailyQuote({ forceRefresh = false } = {}) {
  const textEl = document.getElementById('quote-text');
  const sourceEl = document.getElementById('quote-source');
  const today = todayISO();

  if (!forceRefresh) {
    const cached = Storage.getDailyQuote();
    if (cached && cached.date === today) {
      textEl.textContent = cached.paragraph;
      sourceEl.textContent = `— ${cached.source}`;
      return;
    }
  }

  if (!Storage.getApiKeys().length) {
    textEl.textContent = 'Add a free Gemini (or Groq) API key via "🔑 API Keys" above to unlock your daily discipline passage and 5-minute DSA duels.';
    sourceEl.textContent = '';
    return;
  }

  textEl.textContent = 'Fetching raw passage...';
  sourceEl.textContent = '';

  try {
    const { data } = await callLLM(QUOTE_PROMPT, { temperature: 0.9, expectJson: true });
    const entry = {
      date: today,
      paragraph: data.paragraph || 'Discipline is choosing between what you want now and what you want most.',
      source: data.source || 'Daily Reading'
    };
    Storage.saveDailyQuote(entry);
    textEl.textContent = entry.paragraph;
    sourceEl.textContent = `— ${entry.source}`;
  } catch (err) {
    textEl.textContent = `Could not load passage: ${err.message}`;
  }
}
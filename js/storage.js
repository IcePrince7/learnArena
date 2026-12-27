const KEYS = {
  API_KEYS: 'dsa_arena_api_keys_v1',
  ROUTING_MODE: 'dsa_arena_routing_mode_v1',
  PROBLEMS: 'dsa_arena_problems_v1',
  TWIST_PROMPT: 'dsa_arena_twist_prompt_v1',
  DAILY_QUOTE: 'dsa_arena_daily_quote_v1',
  STATS: 'dsa_arena_stats_v1',
  LOGIN_DATES: 'dsa_arena_login_dates_v1',
  BATTLE_LOGS: 'dsa_arena_battle_logs_v1'
};

export const DEFAULT_TWIST_PROMPT = `You are a tough technical interviewer creating a 5-minute Java DSA duel.
The user already solved: "{{PROBLEM_TITLE}}" (Pattern: {{PROBLEM_PATTERN}}).

Create ONE sharp, twisted variation of this problem that breaks rote memorization and forces rethinking (for example: add negative numbers, enforce O(1) extra space, convert to a live stream, or add a cooldown/window rule).
Keep it crisp enough to analyze and code in Java within 5 minutes.

Return ONLY valid JSON with this exact schema:
{
  "title": "Short punchy name for the twisted problem",
  "problem": "3-5 concise sentences describing the twisted scenario, sample input, and expected output",
  "constraints": "Bullet points of the key constraint twist and target Time/Space complexity"
}`;

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export const Storage = {
  // API Keys: [{ id, label, provider: 'gemini' | 'groq', key }]
  getApiKeys: () => readJSON(KEYS.API_KEYS, []),
  saveApiKeys: (list) => writeJSON(KEYS.API_KEYS, list),

  // Routing mode: 'auto' or 'provider:modelName'
  getRoutingMode: () => localStorage.getItem(KEYS.ROUTING_MODE) || 'auto',
  saveRoutingMode: (mode) => localStorage.setItem(KEYS.ROUTING_MODE, mode),

  // Problems
  getProblems: () => readJSON(KEYS.PROBLEMS, []),
  saveProblems: (list) => writeJSON(KEYS.PROBLEMS, list),

  // Auto-merges any new problems from data/problems.json without deleting user-added ones
  async syncProblemsFromRepo({ replaceAll = false } = {}) {
    try {
      const res = await fetch(`./data/problems.json?v=${Date.now()}`);
      if (!res.ok) throw new Error('Could not fetch data/problems.json');
      const repoList = await res.json();

      if (replaceAll) {
        this.saveProblems(repoList);
        return repoList;
      }

      const existing = this.getProblems();
      const seenTitles = new Set(existing.map((p) => p.title.trim().toLowerCase()));
      const merged = [...existing];

      for (const item of repoList) {
        const key = item.title.trim().toLowerCase();
        if (!seenTitles.has(key)) {
          merged.push(item);
          seenTitles.add(key);
        }
      }
      this.saveProblems(merged);
      return merged;
    } catch {
      return this.getProblems();
    }
  },

  // Editable Twist Prompt
  getTwistPrompt: () => localStorage.getItem(KEYS.TWIST_PROMPT) || DEFAULT_TWIST_PROMPT,
  saveTwistPrompt: (text) => localStorage.setItem(KEYS.TWIST_PROMPT, text),
  resetTwistPrompt: () => {
    localStorage.setItem(KEYS.TWIST_PROMPT, DEFAULT_TWIST_PROMPT);
    return DEFAULT_TWIST_PROMPT;
  },

  // Daily Quote Cache
  getDailyQuote: () => readJSON(KEYS.DAILY_QUOTE, null),
  saveDailyQuote: (obj) => writeJSON(KEYS.DAILY_QUOTE, obj),

  // Duel Stats (Trophies + Duel Win Streak)
  getStats: () => readJSON(KEYS.STATS, { trophies: 0, duelStreak: 0 }),
  recordResult(won) {
    const stats = this.getStats();
    if (won) {
      stats.trophies += 30;
      stats.duelStreak = (stats.duelStreak || 0) + 1;
    } else {
      stats.trophies = Math.max(0, stats.trophies - 15);
      stats.duelStreak = 0;
    }
    writeJSON(KEYS.STATS, stats);
    return stats;
  },

  // Lightweight Login Dates Array: ['2026-12-27', ...]
  getLoginDates: () => readJSON(KEYS.LOGIN_DATES, []),
  saveLoginDates: (dates) => writeJSON(KEYS.LOGIN_DATES, dates),
  // Add a twisted problem to the Problem Bank without duplicates
  addProblemIfNew(title, pattern) {
    const cleanTitle = title.trim();
    const problems = this.getProblems();
    const exists = problems.some((p) => p.title.trim().toLowerCase() === cleanTitle.toLowerCase());
    if (exists) return false;

    problems.unshift({
      id: `p_${Date.now()}`,
      title: cleanTitle,
      pattern: (pattern || 'Twisted Arena Win').trim()
    });
    this.saveProblems(problems);
    return true;
  },

  // Battle Log (auto-capped at 100 newest entries to protect localStorage)
  getBattleLogs: () => readJSON(KEYS.BATTLE_LOGS, []),

  addBattleLog(entry) {
    const logs = this.getBattleLogs();
    logs.unshift(entry);
    const trimmed = logs.slice(0, 100);
    writeJSON(KEYS.BATTLE_LOGS, trimmed);
    return trimmed;
  },

  markBattlePromoted(battleId) {
    const logs = this.getBattleLogs().map((b) =>
      b.id === battleId ? { ...b, promoted: true } : b
    );
    writeJSON(KEYS.BATTLE_LOGS, logs);
  },

  deleteBattleLog(battleId) {
    const logs = this.getBattleLogs().filter((b) => b.id !== battleId);
    writeJSON(KEYS.BATTLE_LOGS, logs);
    return logs;
  },

  clearBattleLogs() {
    writeJSON(KEYS.BATTLE_LOGS, []);
  },

  getBattleLogSizeKB() {
    const raw = localStorage.getItem(KEYS.BATTLE_LOGS) || '[]';
    const bytes = new Blob([raw]).size;
    return (bytes / 1024).toFixed(1);
  }
  
};

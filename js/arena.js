import { Storage } from './storage.js';
import { callLLM } from './api.js';
import { JAVA_STARTER, resetEditorToStarter } from './editor.js';

const DUEL_SECONDS = 5 * 60;

let timerHandle = null;
let remainingSeconds = DUEL_SECONDS;
let activeDuel = null;
let onStatsUpdated = () => {};

function showView(viewId) {
  ['view-home', 'view-loading', 'view-arena'].forEach((id) => {
    document.getElementById(id).classList.toggle('hidden', id !== viewId);
  });
}

function setLoading(title, subtitle) {
  document.getElementById('loading-text').textContent = title;
  document.getElementById('loading-subtext').textContent = subtitle;
  showView('view-loading');
}

function stopTimer() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

function renderTimer() {
  const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const secs = String(remainingSeconds % 60).padStart(2, '0');
  const el = document.getElementById('arena-timer');
  el.textContent = `${mins}:${secs}`;
  el.classList.toggle('urgent', remainingSeconds <= 60);
}

function startTimer(resetClock = true) {
  stopTimer();
  if (resetClock) remainingSeconds = DUEL_SECONDS;
  renderTimer();

  timerHandle = setInterval(() => {
    remainingSeconds -= 1;
    renderTimer();
    if (remainingSeconds <= 0) {
      stopTimer();
      submitAnswer({ timedOut: true });
    }
  }, 1000);
}

function pickTargetProblem() {
  const problems = Storage.getProblems();
  if (!problems.length) {
    throw new Error('Your Problem Bank is empty. Tap "📚 Problems" to add or sync problems.');
  }

  const selectedId = document.getElementById('problem-select').value;
  if (selectedId && selectedId !== 'random') {
    const found = problems.find((p) => p.id === selectedId);
    if (found) return found;
  }
  return problems[Math.floor(Math.random() * problems.length)];
}

function stripCodeFences(text) {
  return text
    .replace(/^```(?:java)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export async function startDuel() {
  let target;
  try {
    target = pickTargetProblem();
  } catch (err) {
    alert(err.message);
    return;
  }

  setLoading('Summoning Twisted Problem...', `Mutating "${target.title}"`);

  const template = Storage.getTwistPrompt();
  const prompt = template
    .replaceAll('{{PROBLEM_TITLE}}', target.title)
    .replaceAll('{{PROBLEM_PATTERN}}', target.pattern || 'General DSA');

  try {
    const { data } = await callLLM(prompt, {
      temperature: 0.85,
      expectJson: true,
      onAttempt: ({ model, label, isFallback }) => {
        document.getElementById('loading-subtext').textContent =
          `${isFallback ? 'Fallback → ' : 'Calling '}${model} (${label})...`;
      }
    });

    activeDuel = {
      baseProblem: target,
      title: data.title || `${target.title} (Twisted)`,
      problem: data.problem || 'Solve the twisted variation.',
      constraints: Array.isArray(data.constraints) ? data.constraints.join('\n') : (data.constraints || '')
    };

    document.getElementById('arena-base-problem').textContent = target.title;
    document.getElementById('arena-twist-title').textContent = activeDuel.title;
    document.getElementById('arena-twist-body').textContent = activeDuel.problem;
    document.getElementById('arena-constraints').textContent = activeDuel.constraints;

    resetEditorToStarter();
    document.getElementById('answer-section').classList.remove('hidden');
    document.getElementById('verdict-section').classList.add('hidden');

    showView('view-arena');
    startTimer(true);
  } catch (err) {
    showView('view-home');
    alert(err.message);
  }
}

// Hardcoded hidden prompt for the "Fill Skeleton" button
async function fillJavaSkeleton() {
  if (!activeDuel) return;
  const btn = document.getElementById('btn-fill-skeleton');
  const ta = document.getElementById('user-answer');

  const hasCustomCode = ta.value.trim() && ta.value.trim() !== JAVA_STARTER.trim();
  if (hasCustomCode && !confirm('Replace your current editor text with a starter Java skeleton?')) {
    return;
  }

  // Pause duel clock while fetching skeleton so network latency does not eat your 5 mins
  stopTimer();
  btn.disabled = true;
  btn.textContent = '⏳ Building...';

  const skeletonPrompt = `You are a Java DSA coach providing a helpful starter skeleton (NOT the full solution).
Twisted Problem: ${activeDuel.title}
Description: ${activeDuel.problem}
Constraints: ${activeDuel.constraints}

Write a clean Java "public class Main" skeleton with:
1. import java.util.*;
2. Sample test input variables initialized inside main().
3. Any key data structure declaration or outer loop/helper method signature that nudges the solver in the right direction.
4. Clear "// TODO: ..." comments wherever the core twisted logic, condition, or update step belongs.

STRICT RULES:
- DO NOT write the actual twist solution or fill in the core condition. Leave those lines blank with // TODO comments so the user thinks through the twist.
- Output ONLY raw Java code. No markdown explanation before or after.`;

  try {
    const { raw } = await callLLM(skeletonPrompt, {
      temperature: 0.3,
      expectJson: false,
      onAttempt: ({ model, isFallback }) => {
        btn.textContent = isFallback ? `↪ ${model.slice(0, 12)}...` : '⏳ Building...';
      }
    });

    ta.value = stripCodeFences(raw);
    const todoIdx = ta.value.indexOf('// TODO');
    if (todoIdx !== -1) {
      ta.focus();
      ta.setSelectionRange(todoIdx, todoIdx);
    }
  } catch (err) {
    alert(`Could not build skeleton: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = '🧩 Fill Skeleton';
    if (activeDuel && !document.getElementById('answer-section').classList.contains('hidden')) {
      startTimer(false);
    }
  }
}

export async function submitAnswer({ surrendered = false, timedOut = false } = {}) {
  if (!activeDuel) return;
  stopTimer();

  const userText = document.getElementById('user-answer').value.trim();
  const isUnchangedStarter = userText === JAVA_STARTER.trim();
  const isAutoLoss = surrendered || (timedOut && (!userText || isUnchangedStarter));

  setLoading(
    isAutoLoss ? 'Revealing Optimal Strategy...' : 'Judging Your Java Solution...',
    'Checking twist edge cases & complexity'
  );

  const judgePrompt = `You are a strict, fair Java DSA duel judge.
Twisted Problem: ${activeDuel.title}
Description: ${activeDuel.problem}
Constraints: ${activeDuel.constraints}

User's submission (Java code, filled skeleton, or written strategy):
${!userText || isUnchangedStarter ? '(No solution submitted — surrendered or timed out)' : userText}

Rules:
- Award "won": true ONLY if the user's code or strategy correctly handles the core twist and meets the target time/space complexity. Minor mobile syntax typos (like a missing semicolon) are completely fine; unimplemented TODOs, missing the twist, or wrong complexity is a loss.
- If no solution was submitted, "won" MUST be false.

Return ONLY valid JSON:
{
  "won": true or false,
  "feedback": "2-3 direct sentences explaining why they won or exactly what broke their logic",
  "optimalStrategy": "3-4 concise sentences giving the clean optimal Java data structure, the key trick for the twist, and Time/Space complexity"
}`;

  try {
    const { data } = await callLLM(judgePrompt, {
      temperature: 0.2,
      expectJson: true,
      onAttempt: ({ model, label, isFallback }) => {
        document.getElementById('loading-subtext').textContent =
          `${isFallback ? 'Fallback → ' : 'Judging with '}${model} (${label})...`;
      }
    });

    const won = isAutoLoss ? false : Boolean(data.won);
    const stats = Storage.recordResult(won);
    onStatsUpdated(stats);

    const banner = document.getElementById('verdict-banner');
    banner.className = `verdict-banner ${won ? 'win' : 'lose'}`;
    banner.textContent = won ? '🏆 VICTORY' : (timedOut ? '⏱️ TIME UP — DEFEAT' : '💀 DEFEAT');

    const delta = document.getElementById('verdict-delta');
    delta.textContent = won
      ? `+30 Trophies • Duel Win Streak: ${stats.duelStreak}`
      : '-15 Trophies • Duel Streak Reset';
    delta.style.color = won ? 'var(--win)' : 'var(--lose)';

    document.getElementById('verdict-feedback').textContent = data.feedback || '';
    document.getElementById('verdict-solution').textContent = data.optimalStrategy || '';

    document.getElementById('answer-section').classList.add('hidden');
    document.getElementById('verdict-section').classList.remove('hidden');
    showView('view-arena');
  } catch (err) {
    showView('view-arena');
    alert(`Grading failed: ${err.message}`);
  }
}

export function exitArena() {
  stopTimer();
  activeDuel = null;
  showView('view-home');
}

export function initArena(statsCallback) {
  onStatsUpdated = statsCallback;
  document.getElementById('btn-start-duel').addEventListener('click', startDuel);
  document.getElementById('btn-fill-skeleton').addEventListener('click', fillJavaSkeleton);
  document.getElementById('btn-submit-answer').addEventListener('click', () => submitAnswer());
  document.getElementById('btn-give-up').addEventListener('click', () => submitAnswer({ surrendered: true }));
  document.getElementById('btn-rematch').addEventListener('click', startDuel);
  document.getElementById('btn-exit-arena').addEventListener('click', exitArena);
  document.getElementById('btn-back-home').addEventListener('click', exitArena);
}
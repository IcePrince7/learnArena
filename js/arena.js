import { Storage } from './storage.js';
import { callLLM } from './api.js';
import { JAVA_STARTER, resetEditorToStarter } from './editor.js';

const DUEL_SECONDS = 5 * 60;
const PASS_THRESHOLD = 85;

let timerHandle = null;
let remainingSeconds = DUEL_SECONDS;
let overtimeSeconds = 0;
let inOvertime = false;
let isPaused = false;

let activeDuel = null;
let usedSkeleton = false;
let lastLoggedBattle = null;
let onStatsUpdated = () => {};
let onProblemsUpdated = () => {};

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

function hideTimeoutModal() {
  document.getElementById('modal-timeout').classList.add('hidden');
}

function showTimeoutModal() {
  document.getElementById('modal-timeout').classList.remove('hidden');
}

function stopTimer() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

function formatMMSS(totalSec) {
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function formatDuration(sec) {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

function renderTimer() {
  const el = document.getElementById('arena-timer');
  const pauseBtn = document.getElementById('btn-pause-timer');

  if (inOvertime) {
    el.textContent = `+${formatMMSS(overtimeSeconds)}`;
    el.classList.remove('urgent');
    el.classList.add('overtime');
  } else {
    el.textContent = formatMMSS(remainingSeconds);
    el.classList.remove('overtime');
    el.classList.toggle('urgent', remainingSeconds <= 60);
  }

  el.classList.toggle('paused', isPaused);
  if (pauseBtn) {
    pauseBtn.textContent = isPaused ? '▶' : '⏸';
    pauseBtn.title = isPaused ? 'Resume timer' : 'Pause timer';
  }
}

function startTimer(resetClock = true) {
  stopTimer();
  if (resetClock) {
    remainingSeconds = DUEL_SECONDS;
    overtimeSeconds = 0;
    inOvertime = false;
    isPaused = false;
  }
  renderTimer();

  if (isPaused) return;

  timerHandle = setInterval(() => {
    if (inOvertime) {
      overtimeSeconds += 1;
      renderTimer();
      return;
    }

    remainingSeconds -= 1;
    renderTimer();

    if (remainingSeconds <= 0) {
      remainingSeconds = 0;
      stopTimer();
      renderTimer();
      showTimeoutModal(); // Ask instead of force-submitting
    }
  }, 1000);
}

function togglePauseTimer() {
  if (!activeDuel || !document.getElementById('verdict-section').classList.contains('hidden')) {
    return;
  }
  isPaused = !isPaused;
  if (isPaused) {
    stopTimer();
    renderTimer();
  } else {
    startTimer(false);
  }
}

function continueInOvertime() {
  hideTimeoutModal();
  inOvertime = true;
  isPaused = false;
  startTimer(false);
  document.getElementById('user-answer').focus();
}

function clamp(val, min, max) {
  const num = Number(val);
  if (Number.isNaN(num)) return min;
  return Math.min(max, Math.max(min, Math.round(num)));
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

  hideTimeoutModal();
  usedSkeleton = false;
  lastLoggedBattle = null;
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

async function fillJavaSkeleton() {
  if (!activeDuel) return;
  const btn = document.getElementById('btn-fill-skeleton');
  const ta = document.getElementById('user-answer');

  const hasCustomCode = ta.value.trim() && ta.value.trim() !== JAVA_STARTER.trim();
  if (hasCustomCode && !confirm('Replace your current editor text with a starter Java skeleton?')) {
    return;
  }

  const wasPaused = isPaused;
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

    usedSkeleton = true;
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
    const isAnswering = activeDuel && !document.getElementById('answer-section').classList.contains('hidden');
    if (isAnswering && !wasPaused) {
      startTimer(false);
    }
  }
}

export async function submitAnswer({ surrendered = false, timedOut = false } = {}) {
  if (!activeDuel) return;
  hideTimeoutModal();
  stopTimer();

  const timeTakenSec = inOvertime
    ? DUEL_SECONDS + overtimeSeconds
    : Math.max(1, DUEL_SECONDS - remainingSeconds);
  const currentOvertimeSec = inOvertime ? overtimeSeconds : 0;

  const userText = document.getElementById('user-answer').value.trim();
  const isUnchangedStarter = userText === JAVA_STARTER.trim();
  const isAutoLoss = surrendered || (timedOut && (!userText || isUnchangedStarter));

  setLoading(
    isAutoLoss ? 'Revealing Optimal Strategy...' : 'Scoring Your Java Solution...',
    'Grading correctness (50), efficiency (30), and clarity (20)'
  );

  const judgePrompt = `You are a strict, fair Java DSA duel judge grading on a 0-100 rubric.
Twisted Problem: ${activeDuel.title}
Description: ${activeDuel.problem}
Constraints: ${activeDuel.constraints}

User's submission (Java code, filled skeleton, or written strategy):
${!userText || isUnchangedStarter ? '(No solution submitted — surrendered or timed out)' : userText}

Scoring Rubric (85+ is a pass):
1. correctness (0 to 50): Handles the core twisted rule and edge cases accurately. Unimplemented TODOs or missing the twist must score <= 25.
2. efficiency (0 to 30): Hits the target Time and Space complexity. Brute force when optimal is required must score <= 12.
3. clarity (0 to 20): Clean Java data structures and loop bounds. Ignore tiny mobile typing typos (missing semicolons or minor capitalization).

If no solution was submitted, all three scores MUST be 0.

Return ONLY valid JSON:
{
  "correctness": integer 0 to 50,
  "efficiency": integer 0 to 30,
  "clarity": integer 0 to 20,
  "feedback": "2-3 direct sentences explaining what earned points and exactly what cost points",
  "optimalStrategy": "3-4 concise sentences giving the clean optimal Java data structure, the key trick for the twist, and Time/Space complexity"
}`;

  try {
    const res = await callLLM(judgePrompt, {
      temperature: 0.2,
      expectJson: true,
      onAttempt: ({ model, label, isFallback }) => {
        document.getElementById('loading-subtext').textContent =
          `${isFallback ? 'Fallback → ' : 'Grading with '}${model} (${label})...`;
      }
    });

    const data = res.data;
    const correctness = isAutoLoss ? 0 : clamp(data.correctness, 0, 50);
    const efficiency = isAutoLoss ? 0 : clamp(data.efficiency, 0, 30);
    const clarity = isAutoLoss ? 0 : clamp(data.clarity, 0, 20);
    const totalScore = correctness + efficiency + clarity;
    const won = !isAutoLoss && totalScore >= PASS_THRESHOLD;

    const stats = Storage.recordResult(won);
    onStatsUpdated(stats);

    lastLoggedBattle = {
      id: `b_${Date.now()}`,
      timestamp: new Date().toISOString(),
      baseProblem: activeDuel.baseProblem.title,
      twistTitle: activeDuel.title,
      problemText: activeDuel.problem,
      constraints: activeDuel.constraints,
      userCode: isUnchangedStarter ? '' : userText,
      score: totalScore,
      breakdown: { correctness, efficiency, clarity },
      won,
      surrendered,
      timedOut,
      overtimeSec: currentOvertimeSec,
      usedSkeleton,
      timeTakenSec,
      model: res.model,
      feedback: data.feedback || '',
      optimalStrategy: data.optimalStrategy || '',
      promoted: false
    };
    Storage.addBattleLog(lastLoggedBattle);

    const banner = document.getElementById('verdict-banner');
    banner.className = `verdict-banner ${won ? 'win' : 'lose'}`;
    banner.textContent = won
      ? `🏆 VICTORY — ${totalScore}%`
      : timedOut
        ? `⏱️ TIME UP — ${totalScore}%`
        : `💀 DEFEAT — ${totalScore}%`;

    const delta = document.getElementById('verdict-delta');
    delta.textContent = won
      ? `+30 Trophies • Duel Win Streak: ${stats.duelStreak}`
      : 'Need 85%+ to win • -15 Trophies • Streak Reset';
    delta.style.color = won ? 'var(--win)' : 'var(--lose)';

    document.getElementById('verdict-score-value').textContent = `${totalScore}%`;
    const fill = document.getElementById('verdict-score-fill');
    fill.style.width = `${totalScore}%`;
    fill.className = `score-fill ${won ? 'win' : 'lose'}`;

    document.getElementById('score-correctness').textContent = `Twist: ${correctness}/50`;
    document.getElementById('score-efficiency').textContent = `Big-O: ${efficiency}/30`;
    document.getElementById('score-clarity').textContent = `Java: ${clarity}/20`;

    const otLabel = currentOvertimeSec > 0 ? ` (+${formatDuration(currentOvertimeSec)} OT)` : '';
    document.getElementById('verdict-meta').textContent =
      `Time Taken: ${formatDuration(timeTakenSec)}${otLabel} • Saved to Battle Log${usedSkeleton ? ' • Used Skeleton' : ''}`;

    document.getElementById('verdict-feedback').textContent = lastLoggedBattle.feedback;
    document.getElementById('verdict-solution').textContent = lastLoggedBattle.optimalStrategy;

    const promoteBtn = document.getElementById('btn-promote-problem');
    promoteBtn.classList.remove('hidden');
    promoteBtn.disabled = false;
    promoteBtn.textContent = won
      ? '➕ Add This Win to Problem Bank'
      : '➕ Add Twisted Problem to Problem Bank';

    document.getElementById('answer-section').classList.add('hidden');
    document.getElementById('verdict-section').classList.remove('hidden');
    showView('view-arena');
  } catch (err) {
    showView('view-arena');
    alert(`Grading failed: ${err.message}`);
  }
}

export function exitArena() {
  hideTimeoutModal();
  stopTimer();
  activeDuel = null;
  inOvertime = false;
  overtimeSeconds = 0;
  isPaused = false;
  showView('view-home');
}

export function initArena(statsCallback, problemsCallback) {
  onStatsUpdated = statsCallback;
  onProblemsUpdated = problemsCallback || (() => {});

  document.getElementById('btn-start-duel').addEventListener('click', startDuel);
  document.getElementById('btn-fill-skeleton').addEventListener('click', fillJavaSkeleton);
  document.getElementById('btn-pause-timer').addEventListener('click', togglePauseTimer);
  document.getElementById('btn-timeout-submit').addEventListener('click', () => submitAnswer({ timedOut: true }));
  document.getElementById('btn-timeout-overtime').addEventListener('click', continueInOvertime);
  document.getElementById('btn-submit-answer').addEventListener('click', () => submitAnswer());
  document.getElementById('btn-give-up').addEventListener('click', () => submitAnswer({ surrendered: true }));
  document.getElementById('btn-rematch').addEventListener('click', startDuel);
  document.getElementById('btn-exit-arena').addEventListener('click', exitArena);
  document.getElementById('btn-back-home').addEventListener('click', exitArena);

  document.getElementById('btn-promote-problem').addEventListener('click', (e) => {
    if (!lastLoggedBattle) return;
    Storage.addProblemIfNew(
      lastLoggedBattle.twistTitle,
      `Twisted from ${lastLoggedBattle.baseProblem}`
    );
    Storage.markBattlePromoted(lastLoggedBattle.id);
    e.target.disabled = true;
    e.target.textContent = '✅ Added to Problem Bank';
    onProblemsUpdated();
  });
}
import { Storage } from './storage.js';

let activeFilter = 'all';
let onProblemsChanged = () => {};

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

function formatTimestamp(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso || '';
  }
}

export function renderBattleLog() {
  const allLogs = Storage.getBattleLogs();
  const winsCount = allLogs.filter((b) => b.won).length;
  const winRate = allLogs.length ? Math.round((winsCount / allLogs.length) * 100) : 0;

  document.getElementById('log-total-count').textContent = allLogs.length;
  document.getElementById('log-win-rate').textContent = `${winRate}%`;
  document.getElementById('log-storage-kb').textContent = `${Storage.getBattleLogSizeKB()} KB`;

  const filtered = allLogs.filter((b) => {
    if (activeFilter === 'wins') return b.won;
    if (activeFilter === 'losses') return !b.won;
    return true;
  });

  const container = document.getElementById('battlelog-list');
  container.innerHTML = '';

  if (!filtered.length) {
    container.innerHTML = '<p class="hint-text">No battles recorded in this filter yet.</p>';
    return;
  }

  filtered.forEach((b) => {
    const item = document.createElement('details');
    item.className = 'battle-item';

    const statusClass = b.won ? 'win' : 'lose';
    const outcomeTag = b.timedOut ? '⏱ Time Up' : b.surrendered ? '🏳 Surrendered' : b.won ? '🏆 Win' : '💀 Defeat';

    item.innerHTML = `
      <summary class="battle-summary">
        <div>
          <div class="battle-title">${escapeHtml(b.twistTitle)}</div>
          <div class="battle-sub">
            ${formatTimestamp(b.timestamp)} • ⏱ ${formatDuration(b.timeTakenSec)}${b.overtimeSec > 0 ? ` (+${formatDuration(b.overtimeSec)} OT)` : ''} • ${outcomeTag}
            ${b.usedSkeleton ? ' • 🧩 Skeleton' : ''}
          </div>
        </div>
        <span class="score-chip ${statusClass}">${b.score}%</span>
      </summary>

      <div class="battle-details">
        <div class="rubric-pills">
          <span class="rubric-pill">Base: ${escapeHtml(b.baseProblem)}</span>
          <span class="rubric-pill">Twist: ${b.breakdown?.correctness ?? 0}/50</span>
          <span class="rubric-pill">Big-O: ${b.breakdown?.efficiency ?? 0}/30</span>
          <span class="rubric-pill">Java: ${b.breakdown?.clarity ?? 0}/20</span>
          <span class="rubric-pill">Model: ${escapeHtml(b.model || 'N/A')}</span>
        </div>

        <div class="verdict-block">
          <h3>Twisted Problem</h3>
          <p>${escapeHtml(b.problemText)}</p>
        </div>

        <div class="verdict-block">
          <h3>Your Java Submission</h3>
          <pre class="code-preview"><code>${escapeHtml(b.userCode || '(No code submitted)')}</code></pre>
        </div>

        <div class="verdict-block">
          <h3>Judge's Verdict</h3>
          <p>${escapeHtml(b.feedback)}</p>
        </div>

        <div class="verdict-block">
          <h3>Optimal Strategy</h3>
          <p>${escapeHtml(b.optimalStrategy)}</p>
        </div>

        <div class="row-actions">
          <button type="button" class="btn btn-secondary" data-copy-code>📋 Copy Code</button>
          <button type="button" class="btn btn-secondary flex-grow" data-promote ${b.promoted ? 'disabled' : ''}>
            ${b.promoted ? '✅ In Problem Bank' : '➕ Add to Problem Bank'}
          </button>
          <button type="button" class="btn-icon" data-delete-log title="Delete entry">🗑</button>
        </div>
      </div>
    `;

    item.querySelector('[data-copy-code]').addEventListener('click', async (e) => {
      try {
        await navigator.clipboard.writeText(b.userCode || '');
        e.target.textContent = '✅ Copied';
        setTimeout(() => { e.target.textContent = '📋 Copy Code'; }, 1200);
      } catch {
        alert('Could not copy automatically. Select and copy from the code box.');
      }
    });

    item.querySelector('[data-promote]').addEventListener('click', (e) => {
      Storage.addProblemIfNew(b.twistTitle, `Twisted from ${b.baseProblem}`);
      Storage.markBattlePromoted(b.id);
      e.target.disabled = true;
      e.target.textContent = '✅ In Problem Bank';
      onProblemsChanged();
    });

    item.querySelector('[data-delete-log]').addEventListener('click', () => {
      Storage.deleteBattleLog(b.id);
      renderBattleLog();
    });

    container.appendChild(item);
  });
}

export function initBattleLog(problemsCallback) {
  onProblemsChanged = problemsCallback;

  document.getElementById('btn-battlelog').addEventListener('click', () => {
    renderBattleLog();
    document.getElementById('modal-battlelog').classList.remove('hidden');
  });

  document.querySelectorAll('[data-log-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.logFilter;
      document.querySelectorAll('[data-log-filter]').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      renderBattleLog();
    });
  });

  document.getElementById('btn-export-logs').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(Storage.getBattleLogs(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dsa-battle-log.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById('btn-clear-logs').addEventListener('click', () => {
    if (!confirm('Delete all saved Battle Log entries on this device?')) return;
    Storage.clearBattleLogs();
    renderBattleLog();
  });
}
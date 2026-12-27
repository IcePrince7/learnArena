import { Storage } from './storage.js';
import { loadDailyQuote } from './quote.js';
import { initArena } from './arena.js';
import { initSettings, renderProblemDropdown } from './settings.js';
import { initJavaEditor } from './editor.js';
import { initStreakCalendar } from './streak.js';
import { initBattleLog } from './battlelog.js';

function renderTrophies(stats = Storage.getStats()) {
  document.getElementById('trophies-count').textContent = stats.trophies;
}

async function boot() {
  renderTrophies();
  initStreakCalendar();
  initJavaEditor();
  initArena(renderTrophies, renderProblemDropdown);
  initBattleLog(renderProblemDropdown);

  await Storage.syncProblemsFromRepo();
  renderProblemDropdown();

  initSettings({
    onKeysChanged: () => loadDailyQuote({ forceRefresh: false })
  });

  initArena(renderTrophies);

  document.getElementById('btn-refresh-quote').addEventListener('click', () => {
    loadDailyQuote({ forceRefresh: true });
  });

  await loadDailyQuote({ forceRefresh: false });
}

boot();
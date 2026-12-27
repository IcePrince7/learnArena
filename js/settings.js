import { Storage } from './storage.js';
import { callLLM } from './api.js';

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeAllModals() {
  document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
}

function maskKey(key) {
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderProblemDropdown() {
  const select = document.getElementById('problem-select');
  const problems = Storage.getProblems();
  select.innerHTML = '';

  const randOpt = document.createElement('option');
  randOpt.value = 'random';
  randOpt.textContent = `🎲 Random Solved Problem (${problems.length} in bank)`;
  select.appendChild(randOpt);

  problems.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.title}${p.pattern ? ` — ${p.pattern}` : ''}`;
    select.appendChild(opt);
  });
}

function renderKeysList() {
  const container = document.getElementById('keys-list');
  const keys = Storage.getApiKeys();
  container.innerHTML = '';

  if (!keys.length) {
    container.innerHTML = '<p class="hint-text">No keys added yet.</p>';
    return;
  }

  keys.forEach((k, idx) => {
    const row = document.createElement('div');
    row.className = 'list-item';

    const main = document.createElement('div');
    main.className = 'list-item-main';
    main.innerHTML = `<strong>#${idx + 1} ${escapeHtml(k.label)}</strong>
      <span class="list-item-sub">${escapeHtml(k.provider.toUpperCase())} • ${maskKey(k.key)}</span>`;

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-icon';
    delBtn.textContent = '🗑';
    delBtn.addEventListener('click', () => {
      const updated = Storage.getApiKeys().filter((item) => item.id !== k.id);
      Storage.saveApiKeys(updated);
      renderKeysList();
    });

    row.append(main, delBtn);
    container.appendChild(row);
  });
}

function renderProblemsList() {
  const container = document.getElementById('problems-list');
  const problems = Storage.getProblems();
  container.innerHTML = '';

  problems.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'list-item';

    const main = document.createElement('div');
    main.className = 'list-item-main';
    main.innerHTML = `<strong>${escapeHtml(p.title)}</strong>
      <span class="list-item-sub">${escapeHtml(p.pattern || 'No pattern note')}</span>`;

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-icon';
    delBtn.textContent = '🗑';
    delBtn.addEventListener('click', () => {
      const updated = Storage.getProblems().filter((item) => item.id !== p.id);
      Storage.saveProblems(updated);
      renderProblemsList();
      renderProblemDropdown();
    });

    row.append(main, delBtn);
    container.appendChild(row);
  });
}

export function initSettings({ onKeysChanged }) {
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });
  document.querySelectorAll('.modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAllModals();
    });
  });

  // --- API Keys Modal ---
  const modeSelect = document.getElementById('mode-select');
  const savedMode = Storage.getRoutingMode();
  modeSelect.value = [...modeSelect.options].some((o) => o.value === savedMode) ? savedMode : 'auto';
  Storage.saveRoutingMode(modeSelect.value);
  modeSelect.addEventListener('change', () => Storage.saveRoutingMode(modeSelect.value));

  document.getElementById('btn-keys').addEventListener('click', () => {
    renderKeysList();
    document.getElementById('api-test-result').textContent = '';
    openModal('modal-keys');
  });

  document.getElementById('btn-add-key').addEventListener('click', () => {
    const label = document.getElementById('key-label-input').value.trim() || 'API Key';
    const provider = document.getElementById('key-provider-select').value;
    const key = document.getElementById('key-value-input').value.trim();
    if (!key) return alert('Paste an API key first.');

    const keys = Storage.getApiKeys();
    keys.push({ id: `k_${Date.now()}`, label, provider, key });
    Storage.saveApiKeys(keys);

    document.getElementById('key-label-input').value = '';
    document.getElementById('key-value-input').value = '';
    renderKeysList();
    onKeysChanged();
  });

  document.getElementById('btn-test-api').addEventListener('click', async () => {
    const out = document.getElementById('api-test-result');
    out.textContent = 'Starting route test...';
    try {
      const res = await callLLM('Reply with exactly: READY', {
        temperature: 0,
        onAttempt: ({ model, label, attempt, total }) => {
          out.textContent = `Testing [${attempt}/${total}] ${model} (${label})...`;
        }
      });
      out.textContent = `✅ Connected via ${res.model} (${res.label})${res.isFallback ? ' [fallback]' : ''}`;
    } catch (err) {
      out.textContent = `❌ ${err.message}`;
    }
  });

  // --- Problems Modal ---
  document.getElementById('btn-problems').addEventListener('click', () => {
    renderProblemsList();
    openModal('modal-problems');
  });

  document.getElementById('btn-add-problem').addEventListener('click', () => {
    const title = document.getElementById('prob-title-input').value.trim();
    const pattern = document.getElementById('prob-pattern-input').value.trim();
    if (!title) return alert('Enter a problem name.');

    const problems = Storage.getProblems();
    problems.unshift({ id: `p_${Date.now()}`, title, pattern });
    Storage.saveProblems(problems);

    document.getElementById('prob-title-input').value = '';
    document.getElementById('prob-pattern-input').value = '';
    renderProblemsList();
    renderProblemDropdown();
  });

  document.getElementById('btn-sync-problems').addEventListener('click', async () => {
    await Storage.syncProblemsFromRepo({ replaceAll: true });
    renderProblemsList();
    renderProblemDropdown();
    alert('Synced cleanly with data/problems.json!');
  });

  document.getElementById('btn-export-problems').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(Storage.getProblems(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'problems.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  const fileInput = document.getElementById('import-file-input');
  document.getElementById('btn-import-problems').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('JSON must be an array.');
      Storage.saveProblems(parsed);
      renderProblemsList();
      renderProblemDropdown();
    } catch (err) {
      alert(`Invalid JSON file: ${err.message}`);
    }
    fileInput.value = '';
  });

  // --- Prompt Editor Modal ---
  const promptEditor = document.getElementById('prompt-editor');
  document.getElementById('btn-prompt').addEventListener('click', () => {
    promptEditor.value = Storage.getTwistPrompt();
    openModal('modal-prompt');
  });

  document.getElementById('btn-save-prompt').addEventListener('click', () => {
    const text = promptEditor.value.trim();
    if (!text) return alert('Prompt cannot be empty.');
    Storage.saveTwistPrompt(text);
    closeAllModals();
  });

  document.getElementById('btn-reset-prompt').addEventListener('click', () => {
    promptEditor.value = Storage.resetTwistPrompt();
  });
}
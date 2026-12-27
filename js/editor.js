export const JAVA_STARTER = `import java.util.*;

public class Main {
    public static void main(String[] args) {
        
    }
}`;

// $0 marks where the cursor lands right after inserting
const BUBBLES = [
  { label: 'for', code: 'for (int i = 0; i < $0; i++) {\n    \n}' },
  { label: 'for:', code: 'for (int num : $0) {\n    \n}' },
  { label: 'while', code: 'while ($0) {\n    \n}' },
  { label: 'if/else', code: 'if ($0) {\n    \n} else {\n    \n}' },
  { label: 'Map', code: 'Map<Integer, Integer> map = new HashMap<>();$0' },
  { label: 'Set', code: 'Set<Integer> set = new HashSet<>();$0' },
  { label: 'List', code: 'List<Integer> list = new ArrayList<>();$0' },
  { label: 'sort', code: 'Arrays.sort($0);' },
  { label: 'max', code: 'Math.max($0, )' },
  { label: 'min', code: 'Math.min($0, )' },
  { label: 'sout', code: 'System.out.println($0);' },
  { label: 'swap', code: 'int temp = arr[$0]; arr[] = arr[]; arr[] = temp;' },
  { label: 'int[]', code: 'int[] $0 = new int[];' },
  { label: '{ }', code: '{\n    $0\n}' }
];

const AUTOCOMPLETE_DICT = [
  { key: 'fori', desc: 'for loop', code: 'for (int i = 0; i < $0; i++) {\n    \n}' },
  { key: 'fore', desc: 'for-each', code: 'for (int x : $0) {\n    \n}' },
  { key: 'while', desc: 'while loop', code: 'while ($0) {\n    \n}' },
  { key: 'ifelse', desc: 'if / else', code: 'if ($0) {\n    \n} else {\n    \n}' },
  { key: 'switch', desc: 'switch', code: 'switch ($0) {\n    case 1:\n        break;\n    default:\n        break;\n}' },
  { key: 'hashmap', desc: 'HashMap', code: 'Map<Integer, Integer> map = new HashMap<>();$0' },
  { key: 'hashset', desc: 'HashSet', code: 'Set<Integer> set = new HashSet<>();$0' },
  { key: 'arraylist', desc: 'ArrayList', code: 'List<Integer> list = new ArrayList<>();$0' },
  { key: 'priorityqueue', desc: 'Min-Heap', code: 'PriorityQueue<Integer> pq = new PriorityQueue<>();$0' },
  { key: 'stack', desc: 'Deque Stack', code: 'Deque<Integer> stack = new ArrayDeque<>();$0' },
  { key: 'queue', desc: 'BFS Queue', code: 'Queue<Integer> q = new LinkedList<>();$0' },
  { key: 'getOrDefault', desc: 'map count', code: 'map.put($0, map.getOrDefault(, 0) + 1);' },
  { key: 'sout', desc: 'print line', code: 'System.out.println($0);' },
  { key: 'sort', desc: 'Arrays.sort', code: 'Arrays.sort($0);' },
  { key: 'max', desc: 'Math.max', code: 'Math.max($0, )' },
  { key: 'min', desc: 'Math.min', code: 'Math.min($0, )' },
  { key: 'abs', desc: 'Math.abs', code: 'Math.abs($0)' },
  { key: 'swap', desc: 'swap ints', code: 'int temp = arr[$0]; arr[] = arr[]; arr[] = temp;' },
  { key: 'return', desc: 'return', code: 'return $0;' }
];

function getCurrentIndent(text, pos) {
  const lineStart = text.lastIndexOf('\n', pos - 1) + 1;
  const line = text.slice(lineStart, pos);
  const match = line.match(/^\s*/);
  return match ? match[0] : '';
}

function insertSnippet(textarea, snippet, replaceLength = 0) {
  const start = textarea.selectionStart - replaceLength;
  const end = textarea.selectionEnd;
  const indent = getCurrentIndent(textarea.value, start);

  // Align multiline snippets with the current indentation level
  const indented = snippet.replaceAll('\n', `\n${indent}`);
  const markerIdx = indented.indexOf('$0');
  const cleanCode = indented.replace('$0', '');

  textarea.value = textarea.value.slice(0, start) + cleanCode + textarea.value.slice(end);
  const cursorPos = markerIdx === -1 ? start + cleanCode.length : start + markerIdx;
  textarea.focus();
  textarea.setSelectionRange(cursorPos, cursorPos);
}

export function resetEditorToStarter() {
  const ta = document.getElementById('user-answer');
  ta.value = JAVA_STARTER;
  const targetPos = JAVA_STARTER.indexOf('        \n') + 8;
  ta.setSelectionRange(targetPos, targetPos);
}

export function initJavaEditor() {
  const ta = document.getElementById('user-answer');
  const bubblesContainer = document.getElementById('snippet-bubbles');
  const acBar = document.getElementById('autocomplete-bar');

  let currentMatches = [];
  let currentWordLen = 0;

  // Render quick-insert bubbles
  bubblesContainer.innerHTML = '';
  BUBBLES.forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bubble-btn';
    btn.textContent = b.label;
    // Prevent losing textarea selection on tap/click
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      insertSnippet(ta, b.code, 0);
      hideAutocomplete();
    });
    bubblesContainer.appendChild(btn);
  });

  function hideAutocomplete() {
    currentMatches = [];
    currentWordLen = 0;
    acBar.classList.add('hidden');
    acBar.innerHTML = '';
  }

  function updateAutocomplete() {
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const match = before.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/);

    if (!match || match[1].length < 2) {
      hideAutocomplete();
      return;
    }

    const prefix = match[1].toLowerCase();
    const hits = AUTOCOMPLETE_DICT
      .filter((item) => item.key.toLowerCase().startsWith(prefix))
      .slice(0, 5);

    if (!hits.length) {
      hideAutocomplete();
      return;
    }

    currentMatches = hits;
    currentWordLen = match[1].length;
    acBar.innerHTML = '';

    hits.forEach((item) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ac-chip';
      chip.innerHTML = `${item.key} <span>${item.desc}</span>`;
      chip.addEventListener('mousedown', (e) => e.preventDefault());
      chip.addEventListener('click', () => {
        insertSnippet(ta, item.code, currentWordLen);
        hideAutocomplete();
      });
      acBar.appendChild(chip);
    });

    acBar.classList.remove('hidden');
  }

  ta.addEventListener('input', updateAutocomplete);
  ta.addEventListener('click', updateAutocomplete);

  // Desktop Tab autocomplete + auto-indentation on Enter
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (currentMatches.length) {
        insertSnippet(ta, currentMatches[0].code, currentWordLen);
        hideAutocomplete();
      } else {
        insertSnippet(ta, '    $0', 0);
      }
      return;
    }

    if (e.key === 'Enter') {
      const pos = ta.selectionStart;
      const indent = getCurrentIndent(ta.value, pos);
      const prevChar = ta.value[pos - 1];
      const extra = prevChar === '{' ? '    ' : '';
      if (indent || extra) {
        e.preventDefault();
        insertSnippet(ta, `\n${extra}$0`, 0);
      }
      hideAutocomplete();
    }
  });

  document.getElementById('btn-reset-code').addEventListener('click', () => {
    resetEditorToStarter();
    hideAutocomplete();
    ta.focus();
  });
}
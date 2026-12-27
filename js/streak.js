import { Storage } from './storage.js';

let viewYear = new Date().getFullYear();
let viewMonth = new Date().getMonth(); // 0-indexed

function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayDiff(isoA, isoB) {
  const msPerDay = 86400000;
  return Math.round((parseISO(isoB) - parseISO(isoA)) / msPerDay);
}

export function recordTodayVisit() {
  const today = formatDateISO(new Date());
  const dates = Storage.getLoginDates();
  if (!dates.includes(today)) {
    dates.push(today);
    dates.sort();
    Storage.saveLoginDates(dates);
  }
  return dates;
}

export function computeStreakStats(dates) {
  if (!dates.length) return { current: 0, best: 0, total: 0 };

  const uniqueSorted = [...new Set(dates)].sort();
  const dateSet = new Set(uniqueSorted);

  // Best streak
  let best = 1;
  let run = 1;
  for (let i = 1; i < uniqueSorted.length; i++) {
    if (dayDiff(uniqueSorted[i - 1], uniqueSorted[i]) === 1) {
      run++;
      best = Math.max(best, run);
    } else {
      run = 1;
    }
  }

  // Current streak counting backwards from today
  let current = 0;
  const cursor = new Date();
  while (dateSet.has(formatDateISO(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { current, best, total: uniqueSorted.length };
}

export function renderStreakCalendar() {
  const dates = Storage.getLoginDates();
  const activeSet = new Set(dates);
  const todayISO = formatDateISO(new Date());
  const stats = computeStreakStats(dates);

  document.getElementById('streak-count').textContent = stats.current;
  document.getElementById('streak-current').textContent = `${stats.current}d`;
  document.getElementById('streak-best').textContent = `${stats.best}d`;
  document.getElementById('streak-total').textContent = stats.total;

  const monthDate = new Date(viewYear, viewMonth, 1);
  const monthName = monthDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  document.getElementById('cal-month-label').textContent = monthName;

  const firstWeekday = monthDate.getDay(); // 0 = Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  for (let i = 0; i < firstWeekday; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-cell empty';
    grid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const cell = document.createElement('div');
    const isActive = activeSet.has(iso);
    const isToday = iso === todayISO;

    cell.className = `cal-cell${isActive ? ' active' : ''}${isToday ? ' today' : ''}`;
    cell.innerHTML = isActive
      ? `<span class="cal-fire">🔥</span><span class="cal-day-num">${day}</span>`
      : `<span class="cal-day-num">${day}</span>`;
    grid.appendChild(cell);
  }
}

export function initStreakCalendar() {
  recordTodayVisit();
  renderStreakCalendar();

  document.getElementById('cal-prev').addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    renderStreakCalendar();
  });

  document.getElementById('cal-next').addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    renderStreakCalendar();
  });
}
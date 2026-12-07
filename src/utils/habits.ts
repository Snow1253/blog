export type HabitColor = 'sakura' | 'lavender' | 'sky' | 'mint' | 'amber';
export type HabitFrequency = 'daily' | 'weekly';

export interface HabitItem {
  id: string;
  name: string;
  color: HabitColor;
  frequencyType: HabitFrequency;
  weeklyTarget: number;
  archived: boolean;
  createdAt: string;
}

export interface HabitLogEntry {
  done: boolean;
  note?: string;
  updatedAt: string;
}

export interface HabitsStore {
  habits: HabitItem[];
  /** logs[habitId][YYYY-MM-DD] */
  logs: Record<string, Record<string, HabitLogEntry>>;
}

export interface HabitHeatmapCell {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export const HABIT_COLORS: Array<{ id: HabitColor; label: string; dot: string; ring: string; bg: string }> = [
  { id: 'sakura', label: '樱粉', dot: '#d9607f', ring: 'ring-rose-400/50', bg: 'bg-rose-500/12' },
  { id: 'lavender', label: '星夜紫', dot: '#6f68d9', ring: 'ring-indigo-400/50', bg: 'bg-indigo-500/12' },
  { id: 'sky', label: '晴空蓝', dot: '#3b8fd9', ring: 'ring-sky-400/50', bg: 'bg-sky-500/12' },
  { id: 'mint', label: '薄荷青', dot: '#2ea889', ring: 'ring-emerald-400/50', bg: 'bg-emerald-500/12' },
  { id: 'amber', label: '琥珀橙', dot: '#d97c43', ring: 'ring-amber-400/50', bg: 'bg-amber-500/12' },
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function dateToKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayDateKey(): string {
  return dateToKey(new Date());
}

export function parseDateKey(key: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || '').trim());
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

export function shiftDateKey(key: string, days: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + days);
  return dateToKey(d);
}

export function weekRangeKeys(key: string): string[] {
  const d = parseDateKey(key);
  const day = d.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + mondayOffset);
  const res: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    res.push(dateToKey(cur));
  }
  return res;
}

export function calcHabitStats(
  habit: HabitItem,
  logsMap: Record<string, HabitLogEntry> | undefined,
  refDateKey: string
): { totalDone: number; weekDone: number; currentStreak: number; longestStreak: number } {
  const entries = logsMap || {};
  const doneKeys = Object.keys(entries)
    .filter((k) => entries[k]?.done)
    .sort();
  const totalDone = doneKeys.length;
  const weekSet = new Set(weekRangeKeys(refDateKey));
  let weekDone = 0;
  for (const k of doneKeys) {
    if (weekSet.has(k)) weekDone++;
  }

  if (habit.frequencyType === 'weekly') {
    const target = Math.max(1, Math.min(7, habit.weeklyTarget || 1));
    const weekCounts = new Map<string, number>();
    for (const k of doneKeys) {
      const mondayKey = weekRangeKeys(k)[0];
      weekCounts.set(mondayKey, (weekCounts.get(mondayKey) ?? 0) + 1);
    }
    const curMonday = weekRangeKeys(refDateKey)[0];
    let currentStreak = 0;
    let cursorMonday = curMonday;
    if ((weekCounts.get(cursorMonday) ?? 0) < target) {
      cursorMonday = shiftDateKey(cursorMonday, -7);
    }
    while ((weekCounts.get(cursorMonday) ?? 0) >= target) {
      currentStreak++;
      cursorMonday = shiftDateKey(cursorMonday, -7);
    }

    let longestStreak = 0;
    const sortedMondays = [...weekCounts.keys()].sort();
    let run = 0;
    let prevMonday = '';
    for (const m of sortedMondays) {
      if ((weekCounts.get(m) ?? 0) < target) {
        run = 0;
        prevMonday = '';
        continue;
      }
      run = prevMonday && shiftDateKey(prevMonday, 7) === m ? run + 1 : 1;
      prevMonday = m;
      if (run > longestStreak) longestStreak = run;
    }
    return { totalDone, weekDone, currentStreak, longestStreak };
  }

  const doneSet = new Set(doneKeys);
  let currentStreak = 0;
  let cursor = doneSet.has(refDateKey) ? refDateKey : shiftDateKey(refDateKey, -1);
  while (doneSet.has(cursor)) {
    currentStreak++;
    cursor = shiftDateKey(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  let prev = '';
  for (const k of doneKeys) {
    run = prev && shiftDateKey(prev, 1) === k ? run + 1 : 1;
    prev = k;
    if (run > longestStreak) longestStreak = run;
  }

  return { totalDone, weekDone, currentStreak, longestStreak };
}

function calcHeatLevel(count: number, maxPerDay: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (maxPerDay <= 1) return 3;
  const ratio = count / maxPerDay;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.8) return 3;
  return 4;
}

export function buildHabitsHeatmap(
  habits: HabitItem[],
  logs: HabitsStore['logs'],
  filterHabitId = '',
  refDateKey = todayDateKey()
) {
  const activeHabits = filterHabitId ? habits.filter((h) => h.id === filterHabitId) : habits.filter((h) => !h.archived);
  const countMap = new Map<string, number>();

  for (const h of activeHabits) {
    const hLogs = logs[h.id] || {};
    for (const [dateKey, entry] of Object.entries(hLogs)) {
      if (entry?.done) {
        countMap.set(dateKey, (countMap.get(dateKey) ?? 0) + 1);
      }
    }
  }

  const end = parseDateKey(refDateKey);
  const start = new Date(end);
  start.setDate(start.getDate() - 52 * 7 - end.getDay());

  const maxPerDay = Math.max(1, activeHabits.length);
  const weeks: HabitHeatmapCell[][] = [];
  const months: Array<{ weekIndex: number; label: string }> = [];
  let total = 0;
  let lastMonth = -1;

  const cursor = new Date(start);
  for (let w = 0; w < 53; w++) {
    const week: HabitHeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const key = dateToKey(cursor);
      const inRange = cursor <= end;
      const count = inRange ? (countMap.get(key) ?? 0) : 0;
      if (inRange) total += count;

      if (d === 0 && cursor.getMonth() !== lastMonth && w > 0) {
        months.push({ weekIndex: w, label: MONTH_NAMES[cursor.getMonth()] });
        lastMonth = cursor.getMonth();
      } else if (w === 0 && d === 0) {
        lastMonth = cursor.getMonth();
      }

      week.push({
        dateKey: key,
        count,
        level: calcHeatLevel(count, maxPerDay),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  return { total, weeks, months };
}

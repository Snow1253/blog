import type { CollectionEntry } from 'astro:content';
import type { PhotoItem } from '../site.config';

export interface ActivityEntry {
  type: 'post' | 'moment' | 'photo';
  actionLabel: string;
  title?: string;
  href: string;
  timestamp: number;
  dateKey: string;
  timeText: string;
}

export interface HeatmapCell {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapMonthLabel {
  weekIndex: number;
  label: string;
}

export interface ActivityHeatmap {
  total: number;
  weeks: HeatmapCell[][];
  months: HeatmapMonthLabel[];
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toDateTimeText(d: Date, dateOnly = false): string {
  const base = toDateKey(d);
  return dateOnly ? base : `${base} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseLocalDate(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;
  // 纯 YYYY-MM-DD 按本地中午解析，避免 UTC 偏移导致前一天/后一天错位
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function calcLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

export function buildActivityData(
  posts: CollectionEntry<'posts'>[],
  moments: CollectionEntry<'moments'>[],
  photos: PhotoItem[]
): { activities: ActivityEntry[]; heatmap: ActivityHeatmap } {
  const activities: ActivityEntry[] = [];

  for (const p of posts) {
    const d = p.data.pubDate;
    activities.push({
      type: 'post',
      actionLabel: '更新了 文章',
      title: p.data.title,
      href: `/posts/${p.id}`,
      timestamp: d.valueOf(),
      dateKey: toDateKey(d),
      timeText: toDateTimeText(d),
    });
  }

  for (const m of moments) {
    const d = m.data.pubDate;
    activities.push({
      type: 'moment',
      actionLabel: '发布了 说说',
      href: '/moments',
      timestamp: d.valueOf(),
      dateKey: toDateKey(d),
      timeText: toDateTimeText(d),
    });
  }

  for (const ph of photos) {
    const d = parseLocalDate(ph.date || '');
    if (!d) continue;
    activities.push({
      type: 'photo',
      actionLabel: '上传了 照片',
      title: ph.title,
      href: '/photowall',
      timestamp: d.valueOf(),
      dateKey: toDateKey(d),
      timeText: toDateTimeText(d, true),
    });
  }

  activities.sort((a, b) => b.timestamp - a.timestamp);

  // 按日汇总次数
  const countMap = new Map<string, number>();
  for (const item of activities) {
    countMap.set(item.dateKey, (countMap.get(item.dateKey) ?? 0) + 1);
  }

  // 构建以今天为结尾、共 53 周（371 天）的 GitHub 式周日~周六网格
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - 52 * 7 - end.getDay());

  const weeks: HeatmapCell[][] = [];
  const months: HeatmapMonthLabel[] = [];
  let total = 0;
  let lastMonth = -1;

  const cursor = new Date(start);
  for (let w = 0; w < 53; w++) {
    const week: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const key = toDateKey(cursor);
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
        level: calcLevel(count),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  return {
    activities,
    heatmap: { total, weeks, months },
  };
}

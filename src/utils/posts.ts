import { getCollection } from 'astro:content';

/** 已发布文章，按时间倒序 */
export async function getPublishedPosts() {
  return (await getCollection('posts', ({ data }) => !data.draft)).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
  );
}

/** 对外公开的碎碎念，按时间倒序 */
export async function getPublicMoments() {
  return (await getCollection('moments', ({ data }) => !data.draft)).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
  );
}

/** 标签及数量，按数量降序 */
export function countTags(posts: Awaited<ReturnType<typeof getPublishedPosts>>) {
  const map = new Map<string, number>();
  for (const p of posts) for (const t of p.data.tags) map.set(t, (map.get(t) ?? 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
}

export function formatDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 粗略阅读时长：中文按 400 字/分钟 */
export function readingStats(body = '') {
  const text = body
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\$\$[\s\S]*?\$\$/g, '')
    .replace(/[#>*_`\-\[\]()!]/g, '');
  const cjk = (text.match(/[\u4e00-\u9fff\u3040-\u30ff]/g) || []).length;
  const words = (text.replace(/[\u4e00-\u9fff\u3040-\u30ff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
  const count = cjk + words;
  return { count, minutes: Math.max(1, Math.round(count / 400)) };
}

/** 优先取 frontmatter 封面，否则自动提取正文中的第一张插图 */
export function resolvePostCover(post: { data: { cover?: string }; body?: string }): string {
  const explicit = String(post.data.cover || '').trim();
  if (explicit) return explicit;
  const body = String(post.body || '');
  const mdMatch = body.match(/!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/);
  if (mdMatch?.[1]) return mdMatch[1];
  const htmlMatch = body.match(/<img[^>]+src=["']([^"']+)["']/i);
  return htmlMatch?.[1] || '';
}

/** 从 Markdown 正文提取纯文本摘要 */
export function postExcerpt(body = '', maxLen = 110): string {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\\#>*_~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return plain.length > maxLen ? `${plain.slice(0, maxLen).trim()}…` : plain;
}

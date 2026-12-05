import { getPublishedPosts, formatDate } from '../utils/posts';

export async function GET() {
  const posts = await getPublishedPosts();
  const data = posts.map((p) => ({
    slug: p.id,
    title: p.data.title,
    description: p.data.description,
    tags: p.data.tags,
    date: formatDate(p.data.pubDate),
  }));

  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

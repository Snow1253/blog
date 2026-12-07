import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import matter from 'gray-matter';

const execFileAsync = promisify(execFile);

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);
const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
};

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function readRequestBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('请求体过大（上限 12MB）'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('JSON 格式解析失败'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeSlug(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\.md$/i, '')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.includes('..')) {
    return null;
  }
  return cleaned;
}

function resolveInside(baseDir, fileName) {
  const target = path.resolve(baseDir, fileName);
  const resolvedBase = path.resolve(baseDir);
  if (!target.startsWith(resolvedBase + path.sep)) {
    throw new Error('非法文件路径');
  }
  return target;
}

function formatDateString(input) {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 19).replace('T', ' ');
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function localAdminPlugin() {
  return {
    name: 'local-astro-admin-api',
    configureServer(server) {
      const rootDir = server.config.root || process.cwd();
      const configPath = path.join(rootDir, 'src', 'site.data.json');
      const postsDir = path.join(rootDir, 'src', 'content', 'posts');
      const momentsDir = path.join(rootDir, 'src', 'content', 'moments');
      const publicDir = path.join(rootDir, 'public');
      const uploadsDir = path.join(publicDir, 'uploads');
      const aboutPath = path.join(rootDir, 'src', 'about.md');

      server.middlewares.use('/__admin_api', async (req, res, next) => {
        const host = String(req.headers.host || '');
        if (!host.startsWith('localhost:') && !host.startsWith('127.0.0.1:')) {
          return sendJson(res, 403, { error: '仅允许本机访问控制台接口' });
        }

        const urlObj = new URL(req.url || '/', 'http://localhost');
        const route = urlObj.pathname;
        const method = req.method || 'GET';

        try {
          // 1. 站点配置读写
          if (route === '/config') {
            if (method === 'GET') {
              const raw = fs.readFileSync(configPath, 'utf-8');
              return sendJson(res, 200, { success: true, data: JSON.parse(raw) });
            }
            if (method === 'POST') {
              const payload = await readRequestBody(req);
              if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
                return sendJson(res, 400, { error: '配置格式无效' });
              }
              fs.writeFileSync(configPath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
              return sendJson(res, 200, { success: true, message: '站点配置已保存' });
            }
          }

          // 2. 文章管理
          if (route === '/posts') {
            fs.mkdirSync(postsDir, { recursive: true });

            if (method === 'GET') {
              const files = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md'));
              const posts = files.map((file) => {
                const slug = file.replace(/\.md$/, '');
                const raw = fs.readFileSync(path.join(postsDir, file), 'utf-8');
                const parsed = matter(raw);
                return {
                  slug,
                  title: parsed.data.title || slug,
                  description: parsed.data.description || '',
                  pubDate: parsed.data.pubDate ? formatDateString(parsed.data.pubDate) : formatDateString(),
                  cover: parsed.data.cover || '',
                  tags: Array.isArray(parsed.data.tags) ? parsed.data.tags : [],
                  pinned: Boolean(parsed.data.pinned),
                  draft: Boolean(parsed.data.draft),
                  content: parsed.content.trim(),
                };
              }).sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
              return sendJson(res, 200, { success: true, items: posts });
            }

            if (method === 'POST') {
              const body = await readRequestBody(req);
              const slug = sanitizeSlug(body.slug || body.title || `post-${Date.now()}`);
              if (!slug) return sendJson(res, 400, { error: '文件名（slug）不合法' });

              const oldSlug = body.originalSlug ? sanitizeSlug(body.originalSlug) : null;
              const targetPath = resolveInside(postsDir, `${slug}.md`);

              const frontmatter = {
                title: String(body.title || '无标题文章').trim(),
                description: String(body.description || '').trim(),
                pubDate: formatDateString(body.pubDate),
                ...(body.cover ? { cover: String(body.cover).trim() } : {}),
                tags: Array.isArray(body.tags)
                  ? body.tags.map((t) => String(t).trim()).filter(Boolean)
                  : [],
                pinned: Boolean(body.pinned),
                draft: Boolean(body.draft),
              };

              const fileText = matter.stringify(String(body.content || '').trim() + '\n', frontmatter);
              fs.writeFileSync(targetPath, fileText, 'utf-8');

              if (oldSlug && oldSlug !== slug) {
                const oldPath = resolveInside(postsDir, `${oldSlug}.md`);
                if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
              }

              return sendJson(res, 200, { success: true, slug, message: '文章已保存' });
            }

            if (method === 'DELETE') {
              const slug = sanitizeSlug(urlObj.searchParams.get('slug'));
              if (!slug) return sendJson(res, 400, { error: '缺少有效的文章 slug' });
              const targetPath = resolveInside(postsDir, `${slug}.md`);
              if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
              return sendJson(res, 200, { success: true, message: '文章已删除' });
            }
          }

          // 3. 碎碎念管理
          if (route === '/moments') {
            fs.mkdirSync(momentsDir, { recursive: true });

            if (method === 'GET') {
              const files = fs.readdirSync(momentsDir).filter((f) => f.endsWith('.md'));
              const moments = files.map((file) => {
                const slug = file.replace(/\.md$/, '');
                const raw = fs.readFileSync(path.join(momentsDir, file), 'utf-8');
                const parsed = matter(raw);
                return {
                  slug,
                  pubDate: parsed.data.pubDate ? formatDateString(parsed.data.pubDate) : formatDateString(),
                  mood: parsed.data.mood || '',
                  location: parsed.data.location || '',
                  images: Array.isArray(parsed.data.images) ? parsed.data.images : [],
                  draft: Boolean(parsed.data.draft),
                  content: parsed.content.trim(),
                };
              }).sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
              return sendJson(res, 200, { success: true, items: moments });
            }

            if (method === 'POST') {
              const body = await readRequestBody(req);
              const slug = sanitizeSlug(body.slug || `moment-${Date.now()}`);
              if (!slug) return sendJson(res, 400, { error: '文件名不合法' });

              const oldSlug = body.originalSlug ? sanitizeSlug(body.originalSlug) : null;
              const targetPath = resolveInside(momentsDir, `${slug}.md`);
              const frontmatter = {
                pubDate: formatDateString(body.pubDate),
                ...(body.mood ? { mood: String(body.mood).trim() } : {}),
                ...(body.location ? { location: String(body.location).trim() } : {}),
                images: Array.isArray(body.images)
                  ? body.images.map((u) => String(u).trim()).filter(Boolean)
                  : [],
                draft: Boolean(body.draft),
              };

              const fileText = matter.stringify(String(body.content || '').trim() + '\n', frontmatter);
              fs.writeFileSync(targetPath, fileText, 'utf-8');

              if (oldSlug && oldSlug !== slug) {
                const oldPath = resolveInside(momentsDir, `${oldSlug}.md`);
                if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
              }
              return sendJson(res, 200, { success: true, slug, message: '碎碎念已保存' });
            }

            if (method === 'DELETE') {
              const slug = sanitizeSlug(urlObj.searchParams.get('slug'));
              if (!slug) return sendJson(res, 400, { error: '缺少有效的碎碎念 ID' });
              const targetPath = resolveInside(momentsDir, `${slug}.md`);
              if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
              return sendJson(res, 200, { success: true, message: '碎碎念已删除' });
            }
          }

          // 4. 本地素材库（public/ 与 public/uploads/）
          if (route === '/assets') {
            fs.mkdirSync(uploadsDir, { recursive: true });

            if (method === 'GET') {
              const listImages = (dir, prefix) => {
                if (!fs.existsSync(dir)) return [];
                return fs.readdirSync(dir, { withFileTypes: true })
                  .filter((d) => d.isFile() && ALLOWED_IMAGE_EXTS.has(path.extname(d.name).toLowerCase()))
                  .map((d) => {
                    const stat = fs.statSync(path.join(dir, d.name));
                    return {
                      name: d.name,
                      url: `${prefix}${d.name}`,
                      size: stat.size,
                      removable: prefix === '/uploads/',
                    };
                  });
              };
              const items = [...listImages(uploadsDir, '/uploads/'), ...listImages(publicDir, '/')];
              return sendJson(res, 200, { success: true, items });
            }

            if (method === 'POST') {
              const body = await readRequestBody(req);
              const match = String(body.dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
              if (!match) return sendJson(res, 400, { error: '无效的图片数据' });

              const rawName = path.basename(String(body.filename || 'image'));
              const rawExt = path.extname(rawName).toLowerCase();
              const mimeExt = MIME_TO_EXT[match[1].toLowerCase()] || '';
              const ext = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : mimeExt;
              if (!ALLOWED_IMAGE_EXTS.has(ext)) {
                return sendJson(res, 400, { error: '仅支持 png/jpg/jpeg/webp/gif/svg/avif 图片' });
              }

              const baseName = sanitizeSlug(path.basename(rawName, rawExt)) || 'img';
              const finalName = `${baseName}-${Date.now().toString(36)}${ext}`;
              const dest = resolveInside(uploadsDir, finalName);
              fs.writeFileSync(dest, Buffer.from(match[2], 'base64'));

              return sendJson(res, 200, { success: true, url: `/uploads/${finalName}`, name: finalName });
            }

            if (method === 'DELETE') {
              const fileUrl = String(urlObj.searchParams.get('url') || '');
              if (!fileUrl.startsWith('/uploads/')) {
                return sendJson(res, 400, { error: '仅允许删除 /uploads/ 目录下的上传图片' });
              }
              const fileName = path.basename(fileUrl);
              const dest = resolveInside(uploadsDir, fileName);
              if (fs.existsSync(dest)) fs.unlinkSync(dest);
              return sendJson(res, 200, { success: true, message: '图片已删除' });
            }
          }

          // 5. 关于页（src/about.md）
          if (route === '/about') {
            if (method === 'GET') {
              const content = fs.existsSync(aboutPath) ? fs.readFileSync(aboutPath, 'utf-8') : '';
              return sendJson(res, 200, { success: true, content });
            }
            if (method === 'POST') {
              const body = await readRequestBody(req);
              fs.writeFileSync(aboutPath, String(body.content ?? '').trimEnd() + '\n', 'utf-8');
              return sendJson(res, 200, { success: true, message: '关于页已保存' });
            }
          }

          // 6. 网易云单曲 / 歌单解析导入
          if (route === '/netease' && method === 'POST') {
            const body = await readRequestBody(req);
            const raw = String(body.input || '').trim();
            if (!raw) return sendJson(res, 400, { error: '请填写网易云歌曲链接、歌单链接或数字 ID' });

            const playlistMatch = raw.match(/playlist(?:\?[^#]*\bid=|\/)(\d+)/i);
            if (playlistMatch) {
              return sendJson(res, 200, { success: true, kind: 'playlist', playlistId: playlistMatch[1] });
            }

            const songMatch = raw.match(/(?:[?&]id=|song\/)(\d+)/i) || raw.match(/^(\d{4,})$/);
            if (!songMatch) {
              return sendJson(res, 400, { error: '未能识别网易云 ID，请粘贴带 id= 的完整链接或纯数字 ID' });
            }
            const id = songMatch[1];

            const detailRes = await fetch(`https://music.163.com/api/song/detail/?id=${id}&ids=%5B${id}%5D`, {
              headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://music.163.com/' },
              signal: AbortSignal.timeout(8000),
            });
            const detailJson = await detailRes.json();
            const song = detailJson?.songs?.[0];
            if (!song) return sendJson(res, 404, { error: `未找到网易云歌曲 (${id})` });

            const title = String(song.name || `曲目 ${id}`);
            const artist = Array.isArray(song.artists) && song.artists.length
              ? song.artists.map((a) => a.name).join(' / ')
              : '未知歌手';
            const rawCover = String(song.album?.picUrl || '');
            const cover = rawCover.replace(/^http:\/\//i, 'https://');

            // 检查官方外链是否放行
            let vipRestricted = song.fee === 1;
            let src = `https://music.163.com/song/media/outer/url?id=${id}.mp3`;
            try {
              const head = await fetch(src, {
                method: 'HEAD',
                headers: { 'User-Agent': 'Mozilla/5.0' },
                redirect: 'manual',
                signal: AbortSignal.timeout(6000),
              });
              const loc = String(head.headers.get('location') || '');
              if (loc.includes('/404') || head.status >= 400) {
                vipRestricted = true;
                src = `https://api.injahow.cn/meting/?server=netease&type=url&id=${id}`;
              }
            } catch {
              // 网络超时保留官方外链地址
            }

            let lrc = '';
            try {
              const lrcRes = await fetch(`https://music.163.com/api/song/lyric?id=${id}&lv=1&tv=-1`, {
                headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://music.163.com/' },
                signal: AbortSignal.timeout(5000),
              });
              const lrcJson = await lrcRes.json();
              if (lrcJson?.lrc?.lyric) lrc = String(lrcJson.lrc.lyric);
            } catch {
              // 忽略歌词获取失败
            }

            return sendJson(res, 200, {
              success: true,
              kind: 'song',
              vipRestricted,
              track: { title, artist, cover, src, ...(lrc ? { lrc } : {}) },
            });
          }

          // 7. 一键提交并推送到 GitHub（触发 Cloudflare Pages 自动部署）
          if (route === '/publish' && method === 'POST') {
            const runGit = (args) =>
              execFileAsync('git', args, { cwd: rootDir, timeout: 60000, windowsHide: true });

            const { stdout: statusOut } = await runGit(['status', '--porcelain']);
            const hasChanges = Boolean(statusOut.trim());
            if (hasChanges) {
              await runGit(['add', '-A']);
              await runGit(['commit', '-m', `update: ${formatDateString()}`]);
            }

            let ahead = 0;
            try {
              const { stdout: countOut } = await runGit(['rev-list', '--count', '@{u}..HEAD']);
              ahead = Number(countOut.trim()) || 0;
            } catch {
              ahead = 1;
            }

            if (ahead === 0 && !hasChanges) {
              return sendJson(res, 200, {
                success: true,
                changed: false,
                message: '云端已是最新，没有需要发布的新改动',
              });
            }

            await runGit(['-c', 'http.version=HTTP/1.1', 'push', 'origin', 'main']);
            return sendJson(res, 200, {
              success: true,
              changed: true,
              message: '已推送到 GitHub！Cloudflare Pages 约 1 分钟内自动更新线上站',
            });
          }

          return next();
        } catch (err) {
          return sendJson(res, 500, { error: err instanceof Error ? err.message : '服务器内部错误' });
        }
      });

      // 本地开发态 /api/habits 接口（模拟 Cloudflare Pages Function，数据存放在被 gitignore 忽略的 src/habits.local.json）
      const habitsPath = path.join(rootDir, 'src', 'habits.local.json');
      const HABITS_COOKIE = 'habits_session';
      const VALID_HABIT_COLORS = new Set(['sakura', 'lavender', 'sky', 'mint', 'amber']);

      const loadLocalHabits = () => {
        if (!fs.existsSync(habitsPath)) return { habits: [], logs: {} };
        try {
          const parsed = JSON.parse(fs.readFileSync(habitsPath, 'utf-8'));
          return {
            habits: Array.isArray(parsed?.habits) ? parsed.habits : [],
            logs: parsed?.logs && typeof parsed.logs === 'object' ? parsed.logs : {},
          };
        } catch {
          return { habits: [], logs: {} };
        }
      };

      const saveLocalHabits = (data) => {
        fs.writeFileSync(habitsPath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
      };

      const signLocalToken = (payloadB64, secret) =>
        crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');

      const isLocalHabitAuthed = (req, secret) => {
        const cookieHeader = String(req.headers.cookie || '');
        const token = cookieHeader
          .split(';')
          .map((s) => s.trim())
          .find((s) => s.startsWith(`${HABITS_COOKIE}=`))
          ?.slice(HABITS_COOKIE.length + 1) || '';
        const [payloadB64, sig] = token.split('.');
        if (!payloadB64 || !sig) return false;
        const expected = signLocalToken(payloadB64, secret);
        if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
          return false;
        }
        try {
          const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
          return typeof payload.exp === 'number' && payload.exp > Date.now();
        } catch {
          return false;
        }
      };

      const readDotEnvValue = (key) => {
        if (process.env[key]) return process.env[key];
        const envPath = path.join(rootDir, '.env');
        if (!fs.existsSync(envPath)) return '';
        const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eq = trimmed.indexOf('=');
          if (eq <= 0) continue;
          if (trimmed.slice(0, eq).trim() === key) {
            return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
          }
        }
        return '';
      };

      server.middlewares.use('/api/habits', async (req, res) => {
        const host = String(req.headers.host || '');
        if (!host.startsWith('localhost:') && !host.startsWith('127.0.0.1:')) {
          return sendJson(res, 403, { error: '仅允许本机访问' });
        }
        res.setHeader('Cache-Control', 'no-store');
        const password = readDotEnvValue('HABITS_PASSWORD') || '123456';
        const secret = readDotEnvValue('HABITS_TOKEN_SECRET') || `habits:${password}`;
        const method = req.method || 'GET';

        try {
          if (method === 'GET') {
            if (!isLocalHabitAuthed(req, secret)) {
              return sendJson(res, 401, { authenticated: false, error: '需要密码登录' });
            }
            return sendJson(res, 200, { authenticated: true, data: loadLocalHabits() });
          }

          if (method === 'POST') {
            const body = await readRequestBody(req);
            const action = String(body?.action || '');

            if (action === 'logout') {
              res.setHeader('Set-Cookie', `${HABITS_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
              return sendJson(res, 200, { ok: true, authenticated: false });
            }

            if (action === 'login') {
              const input = String(body?.password || '');
              const ha = crypto.createHash('sha256').update(input).digest();
              const hb = crypto.createHash('sha256').update(password).digest();
              if (!input || !crypto.timingSafeEqual(ha, hb)) {
                return sendJson(res, 401, { error: '密码不正确' });
              }
              const payloadB64 = Buffer.from(JSON.stringify({ exp: Date.now() + 30 * 24 * 3600 * 1000 })).toString('base64url');
              const sig = signLocalToken(payloadB64, secret);
              res.setHeader('Set-Cookie', `${HABITS_COOKIE}=${payloadB64}.${sig}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`);
              return sendJson(res, 200, { ok: true, authenticated: true, data: loadLocalHabits() });
            }

            if (!isLocalHabitAuthed(req, secret)) {
              return sendJson(res, 401, { authenticated: false, error: '登录已过期，请重新输入密码' });
            }

            const store = loadLocalHabits();
            const nowIso = new Date().toISOString();

            if (action === 'save_habit') {
              const h = body?.habit || {};
              const name = String(h.name || '').trim().slice(0, 60);
              if (!name) return sendJson(res, 400, { error: '请填写习惯名称' });
              const color = VALID_HABIT_COLORS.has(h.color) ? String(h.color) : 'sakura';
              const frequencyType = h.frequencyType === 'weekly' ? 'weekly' : 'daily';
              const weeklyTarget = Math.max(1, Math.min(7, Number(h.weeklyTarget) || 3));
              const archived = Boolean(h.archived);
              const id = String(h.id || '').trim() || `habit-${Date.now().toString(36)}`;
              const idx = store.habits.findIndex((item) => item.id === id);
              if (idx >= 0) {
                store.habits[idx] = { ...store.habits[idx], name, color, frequencyType, weeklyTarget, archived };
              } else {
                store.habits.unshift({ id, name, color, frequencyType, weeklyTarget, archived, createdAt: nowIso });
              }
              saveLocalHabits(store);
              return sendJson(res, 200, { ok: true, data: store, message: '习惯已保存' });
            }

            if (action === 'delete_habit') {
              const id = String(body?.id || '').trim();
              store.habits = store.habits.filter((h) => h.id !== id);
              delete store.logs[id];
              saveLocalHabits(store);
              return sendJson(res, 200, { ok: true, data: store, message: '习惯已删除' });
            }

            if (action === 'toggle_log' || action === 'update_note') {
              const habitId = String(body?.habitId || '').trim();
              const dateKey = String(body?.date || '').trim();
              if (!habitId || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
                return sendJson(res, 400, { error: '参数无效' });
              }
              if (!store.logs[habitId]) store.logs[habitId] = {};
              const prev = store.logs[habitId][dateKey];
              const nextDone = action === 'toggle_log' ? Boolean(body?.done) : Boolean(prev?.done);
              const nextNote =
                body?.note !== undefined ? String(body.note).trim().slice(0, 140) : String(prev?.note || '');
              if (!nextDone && !nextNote) {
                delete store.logs[habitId][dateKey];
              } else {
                store.logs[habitId][dateKey] = {
                  done: nextDone,
                  ...(nextNote ? { note: nextNote } : {}),
                  updatedAt: nowIso,
                };
              }
              saveLocalHabits(store);
              return sendJson(res, 200, { ok: true, data: store });
            }

            return sendJson(res, 400, { error: '未知操作' });
          }

          return sendJson(res, 405, { error: '不支持的请求方法' });
        } catch (err) {
          return sendJson(res, 500, { error: err instanceof Error ? err.message : '服务器内部错误' });
        }
      });
    },
  };
}

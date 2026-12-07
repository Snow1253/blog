interface KVStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface PagesEnv {
  HABITS_KV?: KVStore;
  HABITS_PASSWORD?: string;
  HABITS_TOKEN_SECRET?: string;
}

interface PagesContext {
  request: Request;
  env: PagesEnv;
}

interface HabitRecord {
  id: string;
  name: string;
  color: string;
  frequencyType: 'daily' | 'weekly';
  weeklyTarget: number;
  archived: boolean;
  createdAt: string;
}

interface HabitLogRecord {
  done: boolean;
  note?: string;
  updatedAt: string;
}

interface HabitsData {
  habits: HabitRecord[];
  logs: Record<string, Record<string, HabitLogRecord>>;
}

const DATA_KEY = 'habits_data_v1';
const COOKIE_NAME = 'habits_session';
const VALID_COLORS = new Set(['sakura', 'lavender', 'sky', 'mint', 'amber']);
const encoder = new TextEncoder();

function jsonRes(status: number, body: unknown, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function sha256(text: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return new Uint8Array(buf);
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const ha = await sha256(a);
  const hb = await sha256(b);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

async function signPayload(payloadB64: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  return toBase64Url(new Uint8Array(sig));
}

async function createSessionCookie(secret: string, secure: boolean): Promise<string> {
  const payload = JSON.stringify({ exp: Date.now() + 30 * 24 * 3600 * 1000 });
  const payloadB64 = toBase64Url(encoder.encode(payload));
  const sig = await signPayload(payloadB64, secret);
  return `${COOKIE_NAME}=${payloadB64}.${sig}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${secure ? '; Secure' : ''}`;
}

function parseCookie(header: string | null, name: string): string {
  if (!header) return '';
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return '';
}

async function verifySession(request: Request, secret: string): Promise<boolean> {
  const token = parseCookie(request.headers.get('Cookie'), COOKIE_NAME);
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return false;
  const expectedSig = await signPayload(payloadB64, secret);
  if (!(await constantTimeEqual(sig, expectedSig))) return false;
  const rawBytes = fromBase64Url(payloadB64);
  if (!rawBytes) return false;
  try {
    const payload = JSON.parse(new TextDecoder().decode(rawBytes));
    return typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function normalizeStore(raw: unknown): HabitsData {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<HabitsData>) : {};
  const habits = Array.isArray(obj.habits) ? obj.habits : [];
  const logs = obj.logs && typeof obj.logs === 'object' ? obj.logs : {};
  return { habits, logs };
}

async function loadStore(kv: KVStore): Promise<HabitsData> {
  const raw = await kv.get(DATA_KEY);
  if (!raw) return { habits: [], logs: {} };
  try {
    return normalizeStore(JSON.parse(raw));
  } catch {
    return { habits: [], logs: {} };
  }
}

function checkEnv(env: PagesEnv): { ok: true; kv: KVStore; password: string; secret: string } | { ok: false; res: Response } {
  if (!env.HABITS_KV) {
    return { ok: false, res: jsonRes(503, { error: 'Cloudflare Pages 尚未绑定 HABITS_KV 存储' }) };
  }
  if (!env.HABITS_PASSWORD) {
    return { ok: false, res: jsonRes(503, { error: 'Cloudflare Pages 尚未配置 HABITS_PASSWORD 环境变量' }) };
  }
  const secret = env.HABITS_TOKEN_SECRET || `habits:${env.HABITS_PASSWORD}`;
  return { ok: true, kv: env.HABITS_KV, password: env.HABITS_PASSWORD, secret };
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const cfg = checkEnv(context.env);
  if (!cfg.ok) return cfg.res;
  const authed = await verifySession(context.request, cfg.secret);
  if (!authed) return jsonRes(401, { authenticated: false, error: '需要密码登录' });
  const data = await loadStore(cfg.kv);
  return jsonRes(200, { authenticated: true, data });
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const cfg = checkEnv(context.env);
  if (!cfg.ok) return cfg.res;

  let body: any = {};
  try {
    body = await context.request.json();
  } catch {
    return jsonRes(400, { error: '请求格式无效' });
  }

  const secure = new URL(context.request.url).protocol === 'https:';
  const action = String(body?.action || '');

  if (action === 'logout') {
    return jsonRes(
      200,
      { ok: true, authenticated: false },
      { 'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}` }
    );
  }

  if (action === 'login') {
    const input = String(body?.password || '');
    if (!input || !(await constantTimeEqual(input, cfg.password))) {
      return jsonRes(401, { error: '密码不正确' });
    }
    const cookie = await createSessionCookie(cfg.secret, secure);
    const data = await loadStore(cfg.kv);
    return jsonRes(200, { ok: true, authenticated: true, data }, { 'Set-Cookie': cookie });
  }

  if (!(await verifySession(context.request, cfg.secret))) {
    return jsonRes(401, { authenticated: false, error: '登录已过期，请重新输入密码' });
  }

  const store = await loadStore(cfg.kv);
  const nowIso = new Date().toISOString();

  if (action === 'save_habit') {
    const h = body?.habit || {};
    const name = String(h.name || '').trim().slice(0, 60);
    if (!name) return jsonRes(400, { error: '请填写习惯名称' });

    const color = VALID_COLORS.has(h.color) ? String(h.color) : 'sakura';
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
    await cfg.kv.put(DATA_KEY, JSON.stringify(store));
    return jsonRes(200, { ok: true, data: store, message: '习惯已保存' });
  }

  if (action === 'delete_habit') {
    const id = String(body?.id || '').trim();
    store.habits = store.habits.filter((h) => h.id !== id);
    delete store.logs[id];
    await cfg.kv.put(DATA_KEY, JSON.stringify(store));
    return jsonRes(200, { ok: true, data: store, message: '习惯已删除' });
  }

  if (action === 'toggle_log' || action === 'update_note') {
    const habitId = String(body?.habitId || '').trim();
    const dateKey = String(body?.date || '').trim();
    if (!habitId || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return jsonRes(400, { error: '参数无效' });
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
    await cfg.kv.put(DATA_KEY, JSON.stringify(store));
    return jsonRes(200, { ok: true, data: store });
  }

  return jsonRes(400, { error: '未知操作' });
}

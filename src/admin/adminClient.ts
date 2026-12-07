import { marked } from 'marked';

type PhotoItem = { id: string; title: string; description?: string; url: string; date: string; category?: string };
type ProjectItem = { id: string; title: string; description: string; url?: string; repo?: string; cover?: string; status?: string; tags: string[] };

type SiteData = {
  title: string;
  navPrefix: string;
  navSuffix: string;
  navAfter: string;
  motto: string;
  statusTag: string;
  description: string;
  author: string;
  bio: string;
  avatar: string;
  favicon: string;
  wallpaperDay: string;
  wallpaperNight: string;
  buildDate: string;
  palette: string;
  enableParticles: boolean;
  signatureLines: string[];
  danmaku: { enabled: boolean; items: string[] };
  mascot: { enabled: boolean; name: string; image: string; quotes: string[] };
  social: { github: string; email: string; bilibili: string; qq: string; wechat: string };
  music: {
    enabled: boolean;
    neteasePlaylistId?: string;
    metingApi?: string;
    tracks: Array<{ title: string; artist: string; cover?: string; src: string; lrc?: string }>;
  };
  friends: Array<{ name: string; url: string; avatar: string; description: string; badge?: string }>;
  photos: PhotoItem[];
  projects: ProjectItem[];
  researchStatus: string;
  giscus: { repo: string; repoId: string; category: string; categoryId: string };
};

type PostItem = {
  slug: string;
  originalSlug?: string;
  title: string;
  description: string;
  pubDate: string;
  cover: string;
  tags: string[];
  pinned: boolean;
  draft: boolean;
  content: string;
};

type MomentItem = {
  slug: string;
  originalSlug?: string;
  pubDate: string;
  mood: string;
  location: string;
  images: string[];
  draft: boolean;
  content: string;
};

type AssetItem = {
  name: string;
  url: string;
  size: number;
  removable: boolean;
};

const API = '/__admin_api';

function escapeHtml(str: string): string {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
}

function nowLocalString(dateOnly = false): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return dateOnly ? datePart : `${datePart} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error('本地后台接口未就绪，请重启一次本地服务（关闭旧窗口后再双击「打开博客控制台.bat」）');
  }
  if (!res.ok) throw new Error(data?.error || `请求失败 (${res.status})`);
  return data as T;
}

export function initAdminConsole() {
  const root = document.getElementById('admin-root');
  if (!root) return;

  let siteData: SiteData | null = null;
  let posts: PostItem[] = [];
  let moments: MomentItem[] = [];
  let assets: AssetItem[] = [];
  let activePost: PostItem | null = null;
  let activeMoment: MomentItem | null = null;
  let activeTab = 'settings';
  let pickerCallback: ((url: string) => void) | null = null;

  const toast = (msg: string) => {
    (window as any).showToast?.(msg);
  };

  // --- Tab 切换 ---
  const tabBtns = root.querySelectorAll<HTMLButtonElement>('[data-admin-tab]');
  const tabPanels = root.querySelectorAll<HTMLElement>('[data-admin-panel]');
  const switchTab = (name: string) => {
    activeTab = name;
    tabBtns.forEach((b) => {
      const on = b.dataset.adminTab === name;
      b.classList.toggle('bg-sakura-500', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('shadow', on);
      b.classList.toggle('glass-pill', !on);
    });
    tabPanels.forEach((p) => {
      p.classList.toggle('hidden', p.dataset.adminPanel !== name);
    });
    if (name === 'settings') syncSettingImagePreviews();
  };
  tabBtns.forEach((b) => (b.onclick = () => switchTab(b.dataset.adminTab || 'settings')));

  // --- 表单辅助 ---
  const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? '';
  const setVal = (id: string, v: string) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
    if (el) el.value = v ?? '';
  };
  const checked = (id: string) => Boolean((document.getElementById(id) as HTMLInputElement | null)?.checked);
  const setChecked = (id: string, v: boolean) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (el) el.checked = Boolean(v);
  };

  const uploadImageFile = async (file: File): Promise<string> => {
    if (file.size > 8.5 * 1024 * 1024) {
      throw new Error(`「${file.name || '图片'}」超过 8.5MB 上限，请压缩后再上传`);
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const res = await apiJson<{ url: string }>('/assets', {
      method: 'POST',
      body: JSON.stringify({ filename: file.name || 'image.png', dataUrl }),
    });
    return res.url;
  };

  const uploadImagesBatch = async (
    files: FileList | File[],
    onUploaded: (items: Array<{ name: string; url: string }>) => void
  ) => {
    const imageFiles = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f.name)
    );
    if (imageFiles.length === 0) return;
    toast(`正在上传 ${imageFiles.length} 张图片…`);
    try {
      const uploaded: Array<{ name: string; url: string }> = [];
      for (const file of imageFiles) {
        const url = await uploadImageFile(file);
        uploaded.push({
          name: (file.name || '图片').replace(/\.[^.]+$/, '') || '图片',
          url,
        });
      }
      await loadAssets();
      onUploaded(uploaded);
    } catch (err: any) {
      toast(`上传失败：${err.message}`);
    }
  };

  const insertAtCursor = (textareaId: string, snippet: string, onAfter?: () => void) => {
    const textarea = document.getElementById(textareaId) as HTMLTextAreaElement | null;
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.value = textarea.value.slice(0, start) + snippet + textarea.value.slice(end);
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + snippet.length;
    onAfter?.();
  };

  const insertMarkdownImages = (textareaId: string, items: Array<{ name: string; url: string }>, onAfter?: () => void) => {
    const snippet = items.map((item) => `![${item.name}](${item.url})`).join('\n');
    insertAtCursor(textareaId, snippet, onAfter);
    toast(`已插入 ${items.length} 张图片`);
  };

  const bindDropAndPasteImages = (
    elementId: string,
    onUploaded: (items: Array<{ name: string; url: string }>) => void
  ) => {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.addEventListener('paste', (e: ClipboardEvent) => {
      const files: File[] = [];
      for (const item of Array.from(e.clipboardData?.items || [])) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        uploadImagesBatch(files, onUploaded);
      }
    });
    el.addEventListener('dragover', (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        el.classList.add('ring-2', 'ring-sakura-400');
      }
    });
    el.addEventListener('dragleave', () => {
      el.classList.remove('ring-2', 'ring-sakura-400');
    });
    el.addEventListener('drop', (e: DragEvent) => {
      el.classList.remove('ring-2', 'ring-sakura-400');
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        const hasImg = Array.from(files).some(
          (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f.name)
        );
        if (hasImg) {
          e.preventDefault();
          uploadImagesBatch(files, onUploaded);
        }
      }
    });
  };

  const saveConfigPayload = async (msg = '站点配置已保存，刷新页面即可看到最新效果') => {
    if (!siteData) return;
    const payload: SiteData = {
      ...siteData,
      title: val('cfg-title').trim() || '我的博客',
      navPrefix: val('cfg-navPrefix'),
      navSuffix: val('cfg-navSuffix'),
      navAfter: val('cfg-navAfter'),
      motto: val('cfg-motto'),
      statusTag: val('cfg-statusTag').trim(),
      description: val('cfg-description'),
      author: val('cfg-author').trim() || '博主',
      bio: val('cfg-bio'),
      avatar: val('cfg-avatar').trim() || '/avatar.svg',
      favicon: val('cfg-favicon').trim() || '/avatar.svg',
      wallpaperDay: val('cfg-wallpaperDay').trim(),
      wallpaperNight: val('cfg-wallpaperNight').trim(),
      buildDate: val('cfg-buildDate').trim() || '2026-12-04T22:00:00',
      palette: siteData.palette || 'sakura',
      enableParticles: checked('cfg-enableParticles'),
      signatureLines: val('cfg-signatureLines').split('\n').map((s) => s.trim()).filter(Boolean),
      researchStatus: val('cfg-researchStatus'),
      danmaku: {
        enabled: checked('cfg-danmakuEnabled'),
        items: val('cfg-danmakuItems').split('\n').map((s) => s.trim()).filter(Boolean),
      },
      mascot: {
        enabled: checked('cfg-mascotEnabled'),
        name: val('cfg-mascotName').trim() || '小看板',
        image: val('cfg-mascotImage').trim() || '/avatar.svg',
        quotes: val('cfg-mascotQuotes').split('\n').map((s) => s.trim()).filter(Boolean),
      },
      social: {
        github: val('cfg-github').trim(),
        bilibili: val('cfg-bilibili').trim(),
        email: val('cfg-email').trim(),
        qq: val('cfg-qq').trim(),
        wechat: val('cfg-wechat').trim(),
      },
      music: {
        enabled: checked('cfg-musicEnabled'),
        neteasePlaylistId: val('cfg-neteasePlaylistId').trim(),
        metingApi: val('cfg-metingApi').trim(),
        tracks: siteData.music.tracks.filter((t) => t.src.trim() || t.title.trim()),
      },
      friends: siteData.friends,
      photos: siteData.photos,
      projects: siteData.projects,
      giscus: {
        repo: val('cfg-giscusRepo').trim(),
        repoId: val('cfg-giscusRepoId').trim(),
        category: val('cfg-giscusCategory').trim() || 'Announcements',
        categoryId: val('cfg-giscusCategoryId').trim(),
      },
    };
    await apiJson('/config', { method: 'POST', body: JSON.stringify(payload) });
    siteData = payload;
    toast(msg);
  };

  // --- 1. 友链 / 歌单 / 照片墙 / 项目 编辑器 ---
  const renderFriendsEditor = () => {
    const box = document.getElementById('cfg-friends-list');
    if (!box || !siteData) return;
    box.innerHTML = siteData.friends
      .map(
        (f, i) => `
      <div class="glass-pill rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <div class="sm:col-span-3 flex items-center gap-2">
          <img data-friend-preview="${i}" src="${escapeHtml(f.avatar || '/avatar.svg')}" alt="" class="w-9 h-9 rounded-full object-cover shrink-0 border hairline" />
          <input data-friend-field="name" data-idx="${i}" value="${escapeHtml(f.name)}" placeholder="友链名称" class="admin-input flex-1" />
        </div>
        <input data-friend-field="url" data-idx="${i}" value="${escapeHtml(f.url)}" placeholder="https://..." class="sm:col-span-3 admin-input" />
        <div class="sm:col-span-3 flex items-center gap-1.5">
          <input data-friend-field="avatar" data-idx="${i}" value="${escapeHtml(f.avatar)}" placeholder="头像 URL" class="admin-input flex-1" />
          <label class="px-2.5 py-2 rounded-xl glass-pill text-xs whitespace-nowrap hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">
            上传<input type="file" accept="image/*" data-friend-upload="${i}" class="hidden" />
          </label>
        </div>
        <input data-friend-field="description" data-idx="${i}" value="${escapeHtml(f.description)}" placeholder="一句话简介" class="sm:col-span-2 admin-input" />
        <button type="button" data-del-friend="${i}" class="sm:col-span-1 px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs hover:bg-rose-500 hover:text-white cursor-pointer transition-colors">删</button>
      </div>`
      )
      .join('');

    box.querySelectorAll<HTMLInputElement>('[data-friend-field]').forEach((input) => {
      input.oninput = () => {
        if (!siteData) return;
        const idx = Number(input.dataset.idx);
        const field = input.dataset.friendField as keyof SiteData['friends'][number];
        (siteData.friends[idx] as any)[field] = input.value;
        if (field === 'avatar') {
          const img = box.querySelector<HTMLImageElement>(`[data-friend-preview="${idx}"]`);
          if (img) img.src = input.value.trim() || '/avatar.svg';
        }
      };
    });
    box.querySelectorAll<HTMLInputElement>('[data-friend-upload]').forEach((input) => {
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file || !siteData) return;
        const idx = Number(input.dataset.friendUpload);
        try {
          const url = await uploadImageFile(file);
          siteData.friends[idx].avatar = url;
          renderFriendsEditor();
          await loadAssets();
          toast('友链头像已上传，记得点「保存站点配置」生效');
        } catch (err: any) {
          toast(`上传失败：${err.message}`);
        }
      };
    });
    box.querySelectorAll<HTMLButtonElement>('[data-del-friend]').forEach((btn) => {
      btn.onclick = () => {
        if (!siteData) return;
        siteData.friends.splice(Number(btn.dataset.delFriend), 1);
        renderFriendsEditor();
      };
    });
  };

  const renderTracksEditor = () => {
    const box = document.getElementById('cfg-tracks-list');
    if (!box || !siteData) return;
    if (siteData.music.tracks.length === 0) {
      box.innerHTML = `<p class="text-xs text-ink-400">暂无歌曲，点击右侧「添加歌曲」可填入本地 <code>/music/xxx.mp3</code> 或音频直链。</p>`;
      return;
    }
    box.innerHTML = siteData.music.tracks
      .map(
        (t, i) => `
      <div class="glass-pill rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <input data-track-field="title" data-idx="${i}" value="${escapeHtml(t.title)}" placeholder="歌名" class="sm:col-span-3 admin-input" />
        <input data-track-field="artist" data-idx="${i}" value="${escapeHtml(t.artist)}" placeholder="歌手" class="sm:col-span-2 admin-input" />
        <input data-track-field="src" data-idx="${i}" value="${escapeHtml(t.src)}" placeholder="MP3 路径或直链" class="sm:col-span-4 admin-input" />
        <input data-track-field="cover" data-idx="${i}" value="${escapeHtml(t.cover || '')}" placeholder="封面 URL（可选）" class="sm:col-span-2 admin-input" />
        <button type="button" data-del-track="${i}" class="sm:col-span-1 px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs hover:bg-rose-500 hover:text-white cursor-pointer transition-colors">删</button>
      </div>`
      )
      .join('');

    box.querySelectorAll<HTMLInputElement>('[data-track-field]').forEach((input) => {
      input.oninput = () => {
        if (!siteData) return;
        const idx = Number(input.dataset.idx);
        const field = input.dataset.trackField as keyof SiteData['music']['tracks'][number];
        (siteData.music.tracks[idx] as any)[field] = input.value;
      };
    });
    box.querySelectorAll<HTMLButtonElement>('[data-del-track]').forEach((btn) => {
      btn.onclick = () => {
        if (!siteData) return;
        siteData.music.tracks.splice(Number(btn.dataset.delTrack), 1);
        renderTracksEditor();
      };
    });
  };

  const renderPhotosEditor = () => {
    const box = document.getElementById('admin-photos-list');
    if (!box || !siteData) return;
    if (siteData.photos.length === 0) {
      box.innerHTML = `<p class="md:col-span-2 text-xs sm:text-sm text-ink-400 py-6 text-center">暂无照片，点击上方「上传并添加照片」即可。</p>`;
      return;
    }
    box.innerHTML = siteData.photos
      .map(
        (p, i) => `
      <div class="glass-pill rounded-2xl p-4 space-y-3">
        <div class="aspect-video rounded-xl overflow-hidden bg-ink-100 dark:bg-ink-900">
          <img data-photo-preview="${i}" src="${escapeHtml(p.url || '/avatar.svg')}" alt="" class="w-full h-full object-cover" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input data-photo-field="title" data-idx="${i}" value="${escapeHtml(p.title)}" placeholder="照片标题" class="admin-input" />
          <input data-photo-field="category" data-idx="${i}" value="${escapeHtml(p.category || '')}" placeholder="分类（如：日常 / 风景）" class="admin-input" />
          <div class="flex gap-1.5">
            <input data-photo-field="date" data-idx="${i}" value="${escapeHtml(p.date || '')}" placeholder="YYYY-MM-DD" class="admin-input font-mono flex-1" />
            <button type="button" data-photo-now="${i}" class="glass-pill px-2 rounded-xl text-xs whitespace-nowrap hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">今天</button>
          </div>
          <input data-photo-field="url" data-idx="${i}" value="${escapeHtml(p.url)}" placeholder="/uploads/xxx.jpg" class="admin-input" />
          <input data-photo-field="description" data-idx="${i}" value="${escapeHtml(p.description || '')}" placeholder="简短描述（可选）" class="sm:col-span-2 admin-input" />
        </div>
        <div class="flex justify-end">
          <button type="button" data-del-photo="${i}" class="px-3 py-1 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs hover:bg-rose-500 hover:text-white cursor-pointer transition-colors">删除此照片</button>
        </div>
      </div>`
      )
      .join('');

    box.querySelectorAll<HTMLInputElement>('[data-photo-field]').forEach((input) => {
      input.oninput = () => {
        if (!siteData) return;
        const idx = Number(input.dataset.idx);
        const field = input.dataset.photoField as keyof PhotoItem;
        (siteData.photos[idx] as any)[field] = input.value;
        if (field === 'url') {
          const img = box.querySelector<HTMLImageElement>(`[data-photo-preview="${idx}"]`);
          if (img) img.src = input.value.trim() || '/avatar.svg';
        }
      };
    });
    box.querySelectorAll<HTMLButtonElement>('[data-photo-now]').forEach((btn) => {
      btn.onclick = () => {
        if (!siteData) return;
        siteData.photos[Number(btn.dataset.photoNow)].date = nowLocalString(true);
        renderPhotosEditor();
      };
    });
    box.querySelectorAll<HTMLButtonElement>('[data-del-photo]').forEach((btn) => {
      btn.onclick = () => {
        if (!siteData) return;
        siteData.photos.splice(Number(btn.dataset.delPhoto), 1);
        renderPhotosEditor();
      };
    });
  };

  const renderProjectsEditor = () => {
    const box = document.getElementById('admin-projects-list');
    if (!box || !siteData) return;
    if (siteData.projects.length === 0) {
      box.innerHTML = `<p class="text-xs sm:text-sm text-ink-400 py-6 text-center">暂无项目，点击上方「添加项目」即可。</p>`;
      return;
    }
    box.innerHTML = siteData.projects
      .map(
        (p, i) => `
      <div class="glass-pill rounded-2xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
        <div class="md:col-span-4 space-y-2">
          <input data-proj-field="title" data-idx="${i}" value="${escapeHtml(p.title)}" placeholder="项目名称" class="admin-input" />
          <input data-proj-field="status" data-idx="${i}" value="${escapeHtml(p.status || '')}" placeholder="状态（如：维护中 / 已完成）" class="admin-input" />
          <input data-proj-tags="${i}" value="${escapeHtml((p.tags || []).join(', '))}" placeholder="技术标签（逗号分隔）" class="admin-input" />
        </div>
        <div class="md:col-span-7 space-y-2">
          <textarea data-proj-field="description" data-idx="${i}" rows="2" placeholder="项目简介" class="admin-input">${escapeHtml(p.description)}</textarea>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input data-proj-field="url" data-idx="${i}" value="${escapeHtml(p.url || '')}" placeholder="访问链接 https://..." class="admin-input" />
            <input data-proj-field="repo" data-idx="${i}" value="${escapeHtml(p.repo || '')}" placeholder="GitHub 仓库链接" class="admin-input" />
            <div class="flex gap-1.5">
              <input data-proj-field="cover" data-idx="${i}" value="${escapeHtml(p.cover || '')}" placeholder="封面 URL（可选）" class="admin-input flex-1" />
              <label class="glass-pill px-2.5 py-2 rounded-xl text-xs whitespace-nowrap hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">
                上传<input type="file" accept="image/*" data-proj-upload="${i}" class="hidden" />
              </label>
            </div>
          </div>
        </div>
        <div class="md:col-span-1 flex justify-end">
          <button type="button" data-del-proj="${i}" class="px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs hover:bg-rose-500 hover:text-white cursor-pointer transition-colors">删</button>
        </div>
      </div>`
      )
      .join('');

    box.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-proj-field]').forEach((el) => {
      el.oninput = () => {
        if (!siteData) return;
        const idx = Number(el.dataset.idx);
        const field = el.dataset.projField as keyof ProjectItem;
        (siteData.projects[idx] as any)[field] = el.value;
      };
    });
    box.querySelectorAll<HTMLInputElement>('[data-proj-tags]').forEach((el) => {
      el.oninput = () => {
        if (!siteData) return;
        const idx = Number(el.dataset.projTags);
        siteData.projects[idx].tags = el.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      };
    });
    box.querySelectorAll<HTMLInputElement>('[data-proj-upload]').forEach((input) => {
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file || !siteData) return;
        const idx = Number(input.dataset.projUpload);
        try {
          const url = await uploadImageFile(file);
          siteData.projects[idx].cover = url;
          renderProjectsEditor();
          await loadAssets();
          toast('项目封面已上传，记得点「保存项目列表」生效');
        } catch (err: any) {
          toast(`上传失败：${err.message}`);
        }
      };
    });
    box.querySelectorAll<HTMLButtonElement>('[data-del-proj]').forEach((btn) => {
      btn.onclick = () => {
        if (!siteData) return;
        siteData.projects.splice(Number(btn.dataset.delProj), 1);
        renderProjectsEditor();
      };
    });
  };

  const renderPalettePicker = () => {
    const cur = siteData?.palette || 'sakura';
    document.querySelectorAll<HTMLButtonElement>('[data-cfg-palette]').forEach((btn) => {
      const on = btn.dataset.cfgPalette === cur;
      btn.classList.toggle('ring-2', on);
      btn.classList.toggle('ring-sakura-500', on);
      btn.classList.toggle('bg-sakura-500/12', on);
      btn.onclick = () => {
        if (!siteData) return;
        siteData.palette = btn.dataset.cfgPalette || 'sakura';
        renderPalettePicker();
        (window as any).__themeSettings?.setPalette(siteData.palette);
      };
    });
  };

  const SETTING_IMAGE_FIELDS = [
    { id: 'cfg-avatar', fallback: '/avatar.svg', hideWhenEmpty: false },
    { id: 'cfg-favicon', fallback: '/avatar.svg', hideWhenEmpty: false },
    { id: 'cfg-wallpaperDay', fallback: '', hideWhenEmpty: true },
    { id: 'cfg-wallpaperNight', fallback: '', hideWhenEmpty: true },
  ] as const;

  const syncSettingImagePreviews = () => {
    for (const cfg of SETTING_IMAGE_FIELDS) {
      const preview = document.getElementById(`${cfg.id}-preview`) as HTMLImageElement | null;
      if (!preview) continue;
      const src = val(cfg.id).trim();
      if (cfg.hideWhenEmpty && !src) {
        preview.classList.add('hidden');
        preview.removeAttribute('src');
      } else {
        preview.classList.remove('hidden');
        preview.src = src || cfg.fallback;
      }
    }
  };

  for (const cfg of SETTING_IMAGE_FIELDS) {
    document.getElementById(cfg.id)?.addEventListener('input', syncSettingImagePreviews);
    const uploadEl = document.getElementById(`${cfg.id}-upload`) as HTMLInputElement | null;
    uploadEl?.addEventListener('change', () => {
      if (!uploadEl.files?.length) return;
      uploadImagesBatch(uploadEl.files, (items) => {
        setVal(cfg.id, items[0].url);
        syncSettingImagePreviews();
        toast('图片已上传并填入，记得点「保存站点配置」生效');
      });
      uploadEl.value = '';
    });
  }

  const syncPostCoverPreview = () => {
    const coverUrl = val('post-cover').trim();
    const wrap = document.getElementById('post-cover-preview-wrap');
    const img = document.getElementById('post-cover-preview') as HTMLImageElement | null;
    const urlText = document.getElementById('post-cover-preview-url');
    if (!wrap || !img) return;
    if (coverUrl) {
      img.src = coverUrl;
      if (urlText) urlText.textContent = coverUrl;
      wrap.classList.remove('hidden');
      wrap.classList.add('flex');
    } else {
      wrap.classList.add('hidden');
      wrap.classList.remove('flex');
      img.removeAttribute('src');
    }
  };

  const renderAssetPickerGrid = () => {
    const grid = document.getElementById('asset-picker-grid');
    if (!grid) return;
    const q = val('asset-picker-search').trim().toLowerCase();
    const filtered = q ? assets.filter((a) => a.name.toLowerCase().includes(q) || a.url.toLowerCase().includes(q)) : assets;
    if (filtered.length === 0) {
      grid.innerHTML = `<p class="col-span-full py-10 text-center text-xs sm:text-sm text-ink-400">暂无匹配图片，可点击右上角「上传新图」</p>`;
      return;
    }
    grid.innerHTML = filtered
      .map(
        (a) => `
      <button type="button" data-picker-url="${escapeHtml(a.url)}" class="group glass-pill rounded-2xl overflow-hidden text-left hover:ring-2 hover:ring-sakura-400 transition-all cursor-pointer">
        <div class="aspect-video bg-ink-100 dark:bg-ink-900 overflow-hidden">
          <img src="${escapeHtml(a.url)}" alt="${escapeHtml(a.name)}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
        </div>
        <div class="p-2 text-[11px] truncate text-ink-700 dark:text-ink-200" title="${escapeHtml(a.url)}">${escapeHtml(a.name)}</div>
      </button>`
      )
      .join('');
    grid.querySelectorAll<HTMLButtonElement>('[data-picker-url]').forEach((btn) => {
      btn.onclick = () => {
        const chosen = btn.dataset.pickerUrl || '';
        const cb = pickerCallback;
        closeAssetPicker();
        cb?.(chosen);
      };
    });
  };

  const closeAssetPicker = () => {
    document.getElementById('asset-picker-modal')?.classList.add('hidden');
    pickerCallback = null;
  };

  const openAssetPicker = async (onSelect: (url: string) => void) => {
    pickerCallback = onSelect;
    setVal('asset-picker-search', '');
    document.getElementById('asset-picker-modal')?.classList.remove('hidden');
    if (assets.length === 0) await loadAssets();
    renderAssetPickerGrid();
  };

  document.getElementById('asset-picker-close')?.addEventListener('click', closeAssetPicker);
  document.getElementById('asset-picker-search')?.addEventListener('input', renderAssetPickerGrid);
  document.getElementById('asset-picker-modal')?.addEventListener('click', (e) => {
    const modal = document.getElementById('asset-picker-modal');
    const dialog = document.getElementById('asset-picker-dialog');
    if (e.target === modal && !dialog?.contains(e.target as Node)) closeAssetPicker();
  });
  const pickerUpload = document.getElementById('asset-picker-upload') as HTMLInputElement | null;
  pickerUpload?.addEventListener('change', () => {
    if (!pickerUpload.files?.length) return;
    uploadImagesBatch(pickerUpload.files, (items) => {
      renderAssetPickerGrid();
      if (items.length === 1 && pickerCallback) {
        const cb = pickerCallback;
        closeAssetPicker();
        cb(items[0].url);
      } else {
        toast(`已上传 ${items.length} 张图片到素材库`);
      }
    });
    pickerUpload.value = '';
  });

  document.querySelectorAll<HTMLButtonElement>('[data-pick-asset]').forEach((btn) => {
    btn.onclick = () => {
      const targetId = btn.dataset.pickAsset;
      if (!targetId) return;
      openAssetPicker((url) => {
        setVal(targetId, url);
        if (targetId === 'post-cover') syncPostCoverPreview();
        else syncSettingImagePreviews();
        toast('已选择图片');
      });
    };
  });

  const loadConfig = async () => {
    const res = await apiJson<{ data: SiteData }>('/config');
    siteData = {
      ...res.data,
      palette: res.data.palette || 'sakura',
      signatureLines: Array.isArray(res.data.signatureLines) ? res.data.signatureLines : [],
      danmaku: { enabled: false, items: [], ...(res.data.danmaku || {}) },
      mascot: { enabled: false, name: '小看板', image: '/avatar.svg', quotes: [], ...(res.data.mascot || {}) },
      photos: Array.isArray(res.data.photos) ? res.data.photos : [],
      projects: Array.isArray(res.data.projects) ? res.data.projects : [],
    };
    setVal('cfg-title', siteData.title);
    setVal('cfg-navPrefix', siteData.navPrefix);
    setVal('cfg-navSuffix', siteData.navSuffix);
    setVal('cfg-navAfter', siteData.navAfter);
    setVal('cfg-motto', siteData.motto || '');
    setVal('cfg-statusTag', siteData.statusTag || '');
    setVal('cfg-description', siteData.description);
    setVal('cfg-author', siteData.author);
    setVal('cfg-bio', siteData.bio);
    setVal('cfg-avatar', siteData.avatar);
    setVal('cfg-favicon', siteData.favicon);
    setVal('cfg-wallpaperDay', siteData.wallpaperDay);
    setVal('cfg-wallpaperNight', siteData.wallpaperNight);
    setVal('cfg-buildDate', siteData.buildDate || '2026-12-04T22:00:00');
    setChecked('cfg-enableParticles', siteData.enableParticles);
    renderPalettePicker();
    setVal('cfg-signatureLines', (siteData.signatureLines || []).join('\n'));
    setVal('cfg-researchStatus', siteData.researchStatus || '');
    setChecked('cfg-danmakuEnabled', siteData.danmaku.enabled);
    setVal('cfg-danmakuItems', (siteData.danmaku.items || []).join('\n'));
    setChecked('cfg-mascotEnabled', siteData.mascot.enabled);
    setVal('cfg-mascotName', siteData.mascot.name);
    setVal('cfg-mascotImage', siteData.mascot.image);
    setVal('cfg-mascotQuotes', (siteData.mascot.quotes || []).join('\n'));
    setVal('cfg-github', siteData.social?.github || '');
    setVal('cfg-bilibili', siteData.social?.bilibili || '');
    setVal('cfg-email', siteData.social?.email || '');
    setVal('cfg-qq', siteData.social?.qq || '');
    setVal('cfg-wechat', siteData.social?.wechat || '');
    setVal('cfg-giscusRepo', siteData.giscus?.repo || '');
    setVal('cfg-giscusRepoId', siteData.giscus?.repoId || '');
    setVal('cfg-giscusCategory', siteData.giscus?.category || 'Announcements');
    setVal('cfg-giscusCategoryId', siteData.giscus?.categoryId || '');
    setChecked('cfg-musicEnabled', siteData.music?.enabled ?? true);
    setVal('cfg-neteasePlaylistId', siteData.music?.neteasePlaylistId || '');
    setVal('cfg-metingApi', siteData.music?.metingApi || '');
    syncSettingImagePreviews();
    renderFriendsEditor();
    renderTracksEditor();
    renderPhotosEditor();
    renderProjectsEditor();
  };

  document.getElementById('cfg-add-friend')?.addEventListener('click', () => {
    if (!siteData) return;
    siteData.friends.push({ name: '新友链', url: 'https://', avatar: '/avatar.svg', description: '', badge: '友邻' });
    renderFriendsEditor();
  });

  document.getElementById('cfg-add-track')?.addEventListener('click', () => {
    if (!siteData) return;
    siteData.music.tracks.push({ title: '新歌曲', artist: '歌手', src: '', cover: '' });
    renderTracksEditor();
  });

  document.getElementById('cfg-neteaseImportBtn')?.addEventListener('click', async () => {
    if (!siteData) return;
    const raw = val('cfg-neteaseImport').trim();
    if (!raw) return toast('请先粘贴网易云歌曲链接、歌单链接或 ID');
    const btn = document.getElementById('cfg-neteaseImportBtn') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    try {
      const res = await apiJson<{
        kind: 'song' | 'playlist';
        playlistId?: string;
        vipRestricted?: boolean;
        track?: { title: string; artist: string; cover?: string; src: string; lrc?: string };
      }>('/netease', {
        method: 'POST',
        body: JSON.stringify({ input: raw }),
      });

      if (res.kind === 'playlist' && res.playlistId) {
        setVal('cfg-neteasePlaylistId', res.playlistId);
        setVal('cfg-neteaseImport', '');
        toast(`已识别网易云歌单 ID：${res.playlistId}，点「保存站点配置」后即可同步播放`);
      } else if (res.kind === 'song' && res.track) {
        siteData.music.tracks.push(res.track);
        renderTracksEditor();
        setVal('cfg-neteaseImport', '');
        toast(
          res.vipRestricted
            ? `已导入「${res.track.title}」（网易云标记为 VIP/受限曲目，可能仅能试听或无法播全曲），记得保存配置`
            : `已导入「${res.track.title} — ${res.track.artist}」，记得点保存配置生效`
        );
      }
    } catch (err: any) {
      toast(`导入失败：${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  const mascotUpload = document.getElementById('cfg-mascotUpload') as HTMLInputElement | null;
  mascotUpload?.addEventListener('change', async () => {
    const file = mascotUpload.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file);
      setVal('cfg-mascotImage', url);
      await loadAssets();
      toast('看板娘图片已上传，记得保存站点配置');
    } catch (err: any) {
      toast(`上传失败：${err.message}`);
    }
  });

  document.getElementById('cfg-save-btn')?.addEventListener('click', () => {
    saveConfigPayload().catch((err: any) => toast(`保存失败：${err.message}`));
  });

  // 照片墙动作
  const photoUploadAdd = document.getElementById('photo-upload-add') as HTMLInputElement | null;
  photoUploadAdd?.addEventListener('change', async () => {
    if (!siteData || !photoUploadAdd.files?.length) return;
    for (const file of Array.from(photoUploadAdd.files)) {
      const url = await uploadImageFile(file);
      const baseTitle = file.name.replace(/\.[^.]+$/, '');
      siteData.photos.unshift({
        id: `photo-${Date.now().toString(36)}`,
        title: baseTitle,
        description: '',
        url,
        date: nowLocalString(true),
        category: '',
      });
    }
    photoUploadAdd.value = '';
    renderPhotosEditor();
    await loadAssets();
    toast('照片已添加，记得点击「保存照片墙」');
  });

  document.getElementById('photo-add-btn')?.addEventListener('click', () => {
    if (!siteData) return;
    siteData.photos.unshift({
      id: `photo-${Date.now().toString(36)}`,
      title: '新照片',
      description: '',
      url: '',
      date: nowLocalString(true),
      category: '',
    });
    renderPhotosEditor();
  });

  document.getElementById('photos-save-btn')?.addEventListener('click', () => {
    saveConfigPayload('照片墙已保存').catch((err: any) => toast(`保存失败：${err.message}`));
  });

  // 项目管理动作
  document.getElementById('project-add-btn')?.addEventListener('click', () => {
    if (!siteData) return;
    siteData.projects.unshift({
      id: `proj-${Date.now().toString(36)}`,
      title: '新项目',
      description: '',
      url: '',
      repo: '',
      cover: '',
      status: '进行中',
      tags: [],
    });
    renderProjectsEditor();
  });

  document.getElementById('projects-save-btn')?.addEventListener('click', () => {
    saveConfigPayload('项目列表已保存').catch((err: any) => toast(`保存失败：${err.message}`));
  });

  // --- 2. 文章管理 ---
  const renderPostPreview = () => {
    const preview = document.getElementById('post-md-preview');
    if (!preview) return;
    const raw = val('post-content');
    preview.innerHTML = raw ? (marked.parse(raw) as string) : '<p class="text-ink-400">正文预览区域…</p>';
  };

  const selectPost = (p: PostItem | null) => {
    activePost = p
      ? { ...p, originalSlug: p.slug }
      : {
          slug: `post-${Date.now().toString(36)}`,
          title: '',
          description: '',
          pubDate: nowLocalString(),
          cover: '',
          tags: [],
          pinned: false,
          draft: false,
          content: '',
        };
    setVal('post-title', activePost.title);
    setVal('post-slug', activePost.slug);
    setVal('post-date', activePost.pubDate);
    setVal('post-cover', activePost.cover);
    setVal('post-tags', activePost.tags.join(', '));
    setVal('post-desc', activePost.description);
    setVal('post-content', activePost.content);
    setChecked('post-pinned', activePost.pinned);
    setChecked('post-visible', !activePost.draft);
    syncPostCoverPreview();

    const viewLink = document.getElementById('post-view-link') as HTMLAnchorElement | null;
    if (viewLink) {
      if (p && !p.draft) {
        viewLink.href = `/posts/${encodeURIComponent(p.slug)}`;
        viewLink.classList.remove('hidden');
      } else {
        viewLink.classList.add('hidden');
      }
    }
    renderPostPreview();
  };

  const renderPostsList = () => {
    const list = document.getElementById('posts-sidebar-list');
    if (!list) return;
    if (posts.length === 0) {
      list.innerHTML = '<p class="text-xs text-ink-400 p-2">暂无文章</p>';
      return;
    }
    list.innerHTML = posts
      .map(
        (p) => `
      <button type="button" data-select-post="${escapeHtml(p.slug)}" class="w-full text-left p-3 rounded-2xl transition-colors cursor-pointer ${
          activePost?.slug === p.slug ? 'bg-sakura-500 text-white shadow' : 'glass-pill hover:bg-sakura-500/10'
        }">
        <div class="text-xs sm:text-sm line-clamp-1">${escapeHtml(p.title)}</div>
        <div class="text-[11px] opacity-75 mt-1 flex items-center gap-2">
          <span>${escapeHtml(p.pubDate.slice(0, 10))}</span>
          ${p.pinned ? '<span>· 置顶</span>' : ''}
          ${p.draft ? '<span>· 仅自己可见</span>' : ''}
        </div>
      </button>`
      )
      .join('');

    list.querySelectorAll<HTMLButtonElement>('[data-select-post]').forEach((btn) => {
      btn.onclick = () => {
        const found = posts.find((x) => x.slug === btn.dataset.selectPost) || null;
        selectPost(found);
        renderPostsList();
      };
    });
  };

  const loadPosts = async () => {
    const res = await apiJson<{ items: PostItem[] }>('/posts');
    posts = res.items;
    if (!activePost && posts.length > 0) selectPost(posts[0]);
    else if (!activePost) selectPost(null);
    renderPostsList();
  };

  document.getElementById('post-content')?.addEventListener('input', renderPostPreview);
  document.getElementById('post-cover')?.addEventListener('input', syncPostCoverPreview);
  document.getElementById('post-cover-clear')?.addEventListener('click', () => {
    setVal('post-cover', '');
    syncPostCoverPreview();
  });
  const postCoverUpload = document.getElementById('post-cover-upload') as HTMLInputElement | null;
  postCoverUpload?.addEventListener('change', () => {
    if (!postCoverUpload.files?.length) return;
    uploadImagesBatch(postCoverUpload.files, (items) => {
      setVal('post-cover', items[0].url);
      syncPostCoverPreview();
      toast('封面图已上传');
    });
    postCoverUpload.value = '';
  });
  const postMdUpload = document.getElementById('post-md-upload') as HTMLInputElement | null;
  postMdUpload?.addEventListener('change', () => {
    if (!postMdUpload.files?.length) return;
    uploadImagesBatch(postMdUpload.files, (items) => insertMarkdownImages('post-content', items, renderPostPreview));
    postMdUpload.value = '';
  });
  document.getElementById('post-md-pick')?.addEventListener('click', () => {
    openAssetPicker((url) => insertMarkdownImages('post-content', [{ name: '图片', url }], renderPostPreview));
  });
  bindDropAndPasteImages('post-content', (items) => insertMarkdownImages('post-content', items, renderPostPreview));

  document.getElementById('post-now-btn')?.addEventListener('click', () => {
    setVal('post-date', nowLocalString());
    toast('已填入当前时间');
  });
  document.getElementById('post-new-btn')?.addEventListener('click', () => {
    selectPost(null);
    renderPostsList();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-md-insert]').forEach((btn) => {
    btn.onclick = () => {
      const targetId = btn.dataset.mdTarget || 'post-content';
      const onAfter = targetId === 'about-content' ? renderAboutPreview : renderPostPreview;
      insertAtCursor(targetId, btn.dataset.mdInsert || '', onAfter);
    };
  });

  const savePostForm = async () => {
    const title = val('post-title').trim();
    if (!title) {
      toast('请先填写文章标题');
      return;
    }
    const slug = val('post-slug').trim() || `post-${Date.now().toString(36)}`;
    const res = await apiJson<{ slug: string }>('/posts', {
      method: 'POST',
      body: JSON.stringify({
        originalSlug: activePost?.originalSlug,
        slug,
        title,
        description: val('post-desc').trim(),
        pubDate: val('post-date').trim(),
        cover: val('post-cover').trim(),
        tags: val('post-tags').split(/[,，]/).map((t) => t.trim()).filter(Boolean),
        pinned: checked('post-pinned'),
        draft: !checked('post-visible'),
        content: val('post-content'),
      }),
    });
    await loadPosts();
    const updated = posts.find((p) => p.slug === res.slug) || null;
    selectPost(updated);
    renderPostsList();
    toast('文章已保存');
  };

  document.getElementById('post-save-btn')?.addEventListener('click', () => {
    savePostForm().catch((err: any) => toast(`保存失败：${err.message}`));
  });

  document.getElementById('post-delete-btn')?.addEventListener('click', async () => {
    if (!activePost?.originalSlug) return toast('当前文章还未保存，无需删除');
    if (!confirm(`确定删除文章「${activePost.title}」吗？此操作不可撤销。`)) return;
    try {
      await apiJson(`/posts?slug=${encodeURIComponent(activePost.originalSlug)}`, { method: 'DELETE' });
      activePost = null;
      await loadPosts();
      toast('文章已删除');
    } catch (err: any) {
      toast(`删除失败：${err.message}`);
    }
  });

  // --- 3. 碎碎念管理 ---
  const renderMomentPreview = () => {
    const preview = document.getElementById('moment-md-preview');
    if (!preview) return;
    const raw = val('moment-content').trim();
    preview.innerHTML = raw ? (marked.parse(raw) as string) : '<p class="text-ink-400">正文预览区域…</p>';
  };

  const renderMomentImagesPreview = () => {
    const box = document.getElementById('moment-images-preview');
    if (!box) return;
    const urls = val('moment-images').split('\n').map((u) => u.trim()).filter(Boolean);
    if (urls.length === 0) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = urls
      .map(
        (u, idx) => `
      <div class="relative group w-18 h-18 rounded-xl overflow-hidden border hairline bg-ink-100 dark:bg-ink-900 shrink-0">
        <img src="${escapeHtml(u)}" alt="" class="w-full h-full object-cover" />
        <button type="button" data-del-moment-img="${idx}" aria-label="移除配图" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white text-xs flex items-center justify-center opacity-85 hover:bg-rose-500 cursor-pointer transition-colors">×</button>
      </div>`
      )
      .join('');
    box.querySelectorAll<HTMLButtonElement>('[data-del-moment-img]').forEach((btn) => {
      btn.onclick = () => {
        const next = urls.filter((_, idx) => idx !== Number(btn.dataset.delMomentImg));
        setVal('moment-images', next.join('\n'));
        renderMomentImagesPreview();
      };
    });
  };

  const appendMomentImages = (urls: string[]) => {
    const existing = val('moment-images').split('\n').map((u) => u.trim()).filter(Boolean);
    setVal('moment-images', [...existing, ...urls].join('\n'));
    renderMomentImagesPreview();
    toast(`已添加 ${urls.length} 张配图`);
  };

  const selectMoment = (m: MomentItem | null) => {
    activeMoment = m
      ? { ...m, originalSlug: m.slug }
      : {
          slug: `moment-${Date.now().toString(36)}`,
          pubDate: nowLocalString(),
          mood: '',
          location: '',
          images: [],
          draft: false,
          content: '',
        };
    setVal('moment-slug', activeMoment.slug);
    setVal('moment-date', activeMoment.pubDate);
    setVal('moment-mood', activeMoment.mood);
    setVal('moment-location', activeMoment.location);
    setVal('moment-images', activeMoment.images.join('\n'));
    setVal('moment-content', activeMoment.content);
    setChecked('moment-visible', !activeMoment.draft);
    renderMomentImagesPreview();
    renderMomentPreview();
  };

  const renderMomentsList = () => {
    const list = document.getElementById('moments-sidebar-list');
    if (!list) return;
    if (moments.length === 0) {
      list.innerHTML = '<p class="text-xs text-ink-400 p-2">暂无碎碎念</p>';
      return;
    }
    list.innerHTML = moments
      .map(
        (m) => `
      <button type="button" data-select-moment="${escapeHtml(m.slug)}" class="w-full text-left p-3 rounded-2xl transition-colors cursor-pointer ${
          activeMoment?.slug === m.slug ? 'bg-sakura-500 text-white shadow' : 'glass-pill hover:bg-sakura-500/10'
        }">
        <div class="text-xs line-clamp-2">${escapeHtml(m.content || '空内容')}</div>
        <div class="text-[11px] opacity-75 mt-1">${escapeHtml(m.pubDate.slice(0, 16))}${m.mood ? ` · ${escapeHtml(m.mood)}` : ''}${m.draft ? ' · 仅自己可见' : ''}</div>
      </button>`
      )
      .join('');

    list.querySelectorAll<HTMLButtonElement>('[data-select-moment]').forEach((btn) => {
      btn.onclick = () => {
        const found = moments.find((x) => x.slug === btn.dataset.selectMoment) || null;
        selectMoment(found);
        renderMomentsList();
      };
    });
  };

  const loadMoments = async () => {
    const res = await apiJson<{ items: MomentItem[] }>('/moments');
    moments = res.items;
    if (!activeMoment && moments.length > 0) selectMoment(moments[0]);
    else if (!activeMoment) selectMoment(null);
    renderMomentsList();
  };

  document.getElementById('moment-new-btn')?.addEventListener('click', () => {
    selectMoment(null);
    renderMomentsList();
  });
  document.getElementById('moment-now-btn')?.addEventListener('click', () => {
    setVal('moment-date', nowLocalString());
    toast('已填入当前时间');
  });
  document.getElementById('moment-images')?.addEventListener('input', renderMomentImagesPreview);
  document.getElementById('moment-content')?.addEventListener('input', renderMomentPreview);

  const momentImgUpload = document.getElementById('moment-image-upload') as HTMLInputElement | null;
  momentImgUpload?.addEventListener('change', () => {
    if (!momentImgUpload.files?.length) return;
    uploadImagesBatch(momentImgUpload.files, (items) => appendMomentImages(items.map((x) => x.url)));
    momentImgUpload.value = '';
  });
  document.getElementById('moment-image-pick')?.addEventListener('click', () => {
    openAssetPicker((url) => appendMomentImages([url]));
  });
  bindDropAndPasteImages('moment-images', (items) => appendMomentImages(items.map((x) => x.url)));
  bindDropAndPasteImages('moment-content', (items) => appendMomentImages(items.map((x) => x.url)));

  const saveMomentForm = async () => {
    const content = val('moment-content').trim();
    if (!content) {
      toast('写点内容再保存吧');
      return;
    }
    const slug = val('moment-slug').trim() || `moment-${Date.now().toString(36)}`;
    const res = await apiJson<{ slug: string }>('/moments', {
      method: 'POST',
      body: JSON.stringify({
        originalSlug: activeMoment?.originalSlug,
        slug,
        pubDate: val('moment-date').trim(),
        mood: val('moment-mood').trim(),
        location: val('moment-location').trim(),
        images: val('moment-images').split('\n').map((u) => u.trim()).filter(Boolean),
        draft: !checked('moment-visible'),
        content,
      }),
    });
    await loadMoments();
    selectMoment(moments.find((m) => m.slug === res.slug) || null);
    renderMomentsList();
    toast('碎碎念已发布');
  };

  document.getElementById('moment-save-btn')?.addEventListener('click', () => {
    saveMomentForm().catch((err: any) => toast(`保存失败：${err.message}`));
  });

  document.getElementById('moment-delete-btn')?.addEventListener('click', async () => {
    if (!activeMoment?.originalSlug) return toast('当前碎碎念还未保存，无需删除');
    if (!confirm('确定删除这条碎碎念吗？')) return;
    try {
      await apiJson(`/moments?slug=${encodeURIComponent(activeMoment.originalSlug)}`, { method: 'DELETE' });
      activeMoment = null;
      await loadMoments();
      toast('碎碎念已删除');
    } catch (err: any) {
      toast(`删除失败：${err.message}`);
    }
  });

  // --- 4. 关于页编辑 ---
  const renderAboutPreview = () => {
    const preview = document.getElementById('about-md-preview');
    if (!preview) return;
    const raw = val('about-content');
    preview.innerHTML = raw ? (marked.parse(raw) as string) : '<p class="text-ink-400">关于页预览区域…</p>';
  };

  const loadAbout = async () => {
    const res = await apiJson<{ content: string }>('/about');
    setVal('about-content', res.content || '');
    renderAboutPreview();
  };

  document.getElementById('about-content')?.addEventListener('input', renderAboutPreview);
  const aboutMdUpload = document.getElementById('about-md-upload') as HTMLInputElement | null;
  aboutMdUpload?.addEventListener('change', () => {
    if (!aboutMdUpload.files?.length) return;
    uploadImagesBatch(aboutMdUpload.files, (items) => insertMarkdownImages('about-content', items, renderAboutPreview));
    aboutMdUpload.value = '';
  });
  document.getElementById('about-md-pick')?.addEventListener('click', () => {
    openAssetPicker((url) => insertMarkdownImages('about-content', [{ name: '图片', url }], renderAboutPreview));
  });
  bindDropAndPasteImages('about-content', (items) => insertMarkdownImages('about-content', items, renderAboutPreview));
  const saveAboutForm = async () => {
    await apiJson('/about', {
      method: 'POST',
      body: JSON.stringify({ content: val('about-content') }),
    });
    toast('关于页已保存');
  };

  document.getElementById('about-save-btn')?.addEventListener('click', () => {
    saveAboutForm().catch((err: any) => toast(`保存失败：${err.message}`));
  });

  // --- 5. 素材库 ---
  const renderAssetsGrid = () => {
    const grid = document.getElementById('assets-grid');
    if (!grid) return;
    grid.innerHTML = assets
      .map(
        (a) => `
      <div class="glass-pill rounded-2xl overflow-hidden flex flex-col">
        <div class="aspect-video bg-ink-100 dark:bg-ink-900 overflow-hidden">
          <img src="${escapeHtml(a.url)}" alt="${escapeHtml(a.name)}" loading="lazy" class="w-full h-full object-cover" />
        </div>
        <div class="p-3 space-y-2">
          <div class="text-xs truncate" title="${escapeHtml(a.url)}">${escapeHtml(a.url)}</div>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" data-copy-url="${escapeHtml(a.url)}" class="px-2 py-1 rounded-lg bg-sakura-500/15 text-sakura-600 dark:text-sakura-300 text-[11px] hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">复制路径</button>
            <button type="button" data-use-avatar="${escapeHtml(a.url)}" class="px-2 py-1 rounded-lg bg-ink-500/10 text-ink-700 dark:text-ink-200 text-[11px] hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">设为头像</button>
            <button type="button" data-use-day="${escapeHtml(a.url)}" class="px-2 py-1 rounded-lg bg-ink-500/10 text-ink-700 dark:text-ink-200 text-[11px] hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">日间壁纸</button>
            <button type="button" data-use-night="${escapeHtml(a.url)}" class="px-2 py-1 rounded-lg bg-ink-500/10 text-ink-700 dark:text-ink-200 text-[11px] hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">夜间壁纸</button>
            <button type="button" data-use-mascot="${escapeHtml(a.url)}" class="px-2 py-1 rounded-lg bg-ink-500/10 text-ink-700 dark:text-ink-200 text-[11px] hover:bg-sakura-500 hover:text-white cursor-pointer transition-colors">设为看板娘</button>
            ${
              a.removable
                ? `<button type="button" data-del-asset="${escapeHtml(a.url)}" class="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[11px] hover:bg-rose-500 hover:text-white cursor-pointer transition-colors">删除</button>`
                : ''
            }
          </div>
        </div>
      </div>`
      )
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-copy-url]').forEach((b) => {
      b.onclick = () => {
        const u = b.dataset.copyUrl || '';
        navigator.clipboard?.writeText(u);
        toast(`已复制路径：${u}`);
      };
    });
    grid.querySelectorAll<HTMLButtonElement>('[data-use-avatar]').forEach((b) => {
      b.onclick = () => {
        setVal('cfg-avatar', b.dataset.useAvatar || '');
        switchTab('settings');
        toast('已填入头像栏，记得点「保存站点配置」生效');
      };
    });
    grid.querySelectorAll<HTMLButtonElement>('[data-use-day]').forEach((b) => {
      b.onclick = () => {
        setVal('cfg-wallpaperDay', b.dataset.useDay || '');
        switchTab('settings');
        toast('已填入日间壁纸栏，记得点「保存站点配置」生效');
      };
    });
    grid.querySelectorAll<HTMLButtonElement>('[data-use-night]').forEach((b) => {
      b.onclick = () => {
        setVal('cfg-wallpaperNight', b.dataset.useNight || '');
        switchTab('settings');
        toast('已填入夜间壁纸栏，记得点「保存站点配置」生效');
      };
    });
    grid.querySelectorAll<HTMLButtonElement>('[data-use-mascot]').forEach((b) => {
      b.onclick = () => {
        setVal('cfg-mascotImage', b.dataset.useMascot || '');
        switchTab('settings');
        toast('已填入看板娘立绘栏，记得点「保存站点配置」生效');
      };
    });
    grid.querySelectorAll<HTMLButtonElement>('[data-del-asset]').forEach((b) => {
      b.onclick = async () => {
        const u = b.dataset.delAsset || '';
        if (!confirm(`确定删除 ${u} 吗？`)) return;
        await apiJson(`/assets?url=${encodeURIComponent(u)}`, { method: 'DELETE' });
        await loadAssets();
        toast('图片已删除');
      };
    });
  };

  const loadAssets = async () => {
    const res = await apiJson<{ items: AssetItem[] }>('/assets');
    assets = res.items;
    renderAssetsGrid();
  };

  const uploadInput = document.getElementById('asset-upload-input') as HTMLInputElement | null;
  uploadInput?.addEventListener('change', async () => {
    const files = uploadInput.files;
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      await uploadImageFile(file);
    }
    uploadInput.value = '';
    await loadAssets();
    toast('图片上传完成');
  });

  const saveCurrentTab = async () => {
    if (activeTab === 'settings') {
      await saveConfigPayload('站点配置已保存');
    } else if (activeTab === 'photos') {
      await saveConfigPayload('照片墙已保存');
    } else if (activeTab === 'projects') {
      await saveConfigPayload('项目列表已保存');
    } else if (activeTab === 'posts') {
      if (val('post-title').trim()) {
        await savePostForm();
      }
    } else if (activeTab === 'moments') {
      if (val('moment-content').trim()) {
        await saveMomentForm();
      }
    } else if (activeTab === 'about') {
      await saveAboutForm();
    }
  };

  const publishBtn = document.getElementById('admin-publish-btn') as HTMLButtonElement | null;
  publishBtn?.addEventListener('click', async () => {
    if (!publishBtn) return;
    const labelEl = publishBtn.querySelector('span');
    publishBtn.disabled = true;
    if (labelEl) labelEl.textContent = '发布中…';
    try {
      await saveCurrentTab();
      toast('正在同步到 GitHub 与 Cloudflare Pages…');
      const res = await apiJson<{ message: string }>('/publish', { method: 'POST' });
      toast(res.message || '发布完成');
    } catch (err: any) {
      toast(`发布失败：${err.message}`);
    } finally {
      publishBtn.disabled = false;
      if (labelEl) labelEl.textContent = '保存并发布到云端';
    }
  });

  const onAdminKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.getElementById('asset-picker-modal')?.classList.contains('hidden')) {
      closeAssetPicker();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (!document.getElementById('admin-root')) return;
      e.preventDefault();
      saveCurrentTab().catch((err: any) => toast(`保存失败：${err.message}`));
    }
  };
  document.addEventListener('keydown', onAdminKeydown);
  document.addEventListener('astro:before-swap', () => document.removeEventListener('keydown', onAdminKeydown), { once: true });

  Promise.all([loadConfig(), loadPosts(), loadMoments(), loadAbout(), loadAssets()]).catch((err) => {
    toast(`初始化加载失败：${err.message}`);
  });
}

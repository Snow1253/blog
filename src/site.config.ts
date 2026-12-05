import rawConfig from './site.data.json';
import { PALETTE_IDS, type PaletteId } from './utils/palettes';

export interface SocialConfig {
  github?: string;
  email?: string;
  bilibili?: string;
  qq?: string;
  wechat?: string;
}

export interface FriendItem {
  name: string;
  url: string;
  avatar: string;
  description: string;
  badge?: string;
}

export interface MusicTrack {
  title: string;
  artist: string;
  cover?: string;
  /** 可放本地 public/music/xxx.mp3 路径或音频直链 */
  src: string;
  /** 可选：LRC 歌词原文或歌词链接 */
  lrc?: string;
}

export interface PhotoItem {
  id: string;
  title: string;
  description?: string;
  url: string;
  date: string;
  category?: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  url?: string;
  repo?: string;
  cover?: string;
  status?: string;
  tags: string[];
}

export interface SiteConfig {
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
  palette: PaletteId;
  enableParticles: boolean;
  signatureLines: string[];
  danmaku: {
    enabled: boolean;
    items: string[];
  };
  mascot: {
    enabled: boolean;
    name: string;
    image: string;
    quotes: string[];
  };
  social: SocialConfig;
  music: {
    enabled: boolean;
    neteasePlaylistId?: string;
    metingApi?: string;
    tracks: MusicTrack[];
  };
  friends: FriendItem[];
  photos: PhotoItem[];
  projects: ProjectItem[];
  researchStatus: string;
  giscus: {
    repo: string;
    repoId: string;
    category: string;
    categoryId: string;
  };
}

const defaults: Partial<SiteConfig> = {
  motto: '',
  statusTag: '',
  buildDate: '2026-12-04T22:00:00',
  palette: 'sakura',
  signatureLines: [],
  danmaku: { enabled: false, items: [] },
  mascot: { enabled: false, name: '小看板', image: '/avatar.svg', quotes: [] },
  photos: [],
  projects: [],
  researchStatus: '',
};

const rawPalette = (rawConfig as Partial<SiteConfig>).palette;

export const siteConfig: SiteConfig = {
  ...defaults,
  ...(rawConfig as Partial<SiteConfig>),
  palette: (rawPalette && PALETTE_IDS.has(rawPalette) ? rawPalette : 'sakura') as PaletteId,
  music: { enabled: true, neteasePlaylistId: '', metingApi: '', tracks: [], ...(rawConfig as Partial<SiteConfig>).music },
  danmaku: { enabled: false, items: [], ...(rawConfig as Partial<SiteConfig>).danmaku },
  mascot: { enabled: false, name: '小看板', image: '/avatar.svg', quotes: [], ...(rawConfig as Partial<SiteConfig>).mascot },
  photos: Array.isArray((rawConfig as Partial<SiteConfig>).photos) ? (rawConfig as SiteConfig).photos : [],
  projects: Array.isArray((rawConfig as Partial<SiteConfig>).projects) ? (rawConfig as SiteConfig).projects : [],
  signatureLines: Array.isArray((rawConfig as Partial<SiteConfig>).signatureLines)
    ? (rawConfig as SiteConfig).signatureLines
    : [],
} as SiteConfig;

/** 站名：优先使用「前缀 + 分隔 + 后缀」三段式，否则回退到 title */
export const brandParts = siteConfig.navPrefix || siteConfig.navAfter
  ? { prefix: siteConfig.navPrefix, mid: siteConfig.navSuffix, suffix: siteConfig.navAfter }
  : { prefix: siteConfig.title, mid: '', suffix: '' };

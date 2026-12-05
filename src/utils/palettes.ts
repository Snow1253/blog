export type PaletteId = 'sakura' | 'lavender' | 'sky' | 'mint' | 'amber';

export interface PaletteMeta {
  id: PaletteId;
  name: string;
  hint: string;
  swatch: string;
  /** 日间花瓣 RGB */
  petalRgb: string;
  /** 夜间萤火虫 RGB */
  glowRgb: string;
}

export const PALETTES: PaletteMeta[] = [
  {
    id: 'sakura',
    name: '樱粉',
    hint: '温柔晚霞',
    swatch: '#d9607f',
    petalRgb: '244, 162, 189',
    glowRgb: '167, 243, 208',
  },
  {
    id: 'lavender',
    name: '星夜紫',
    hint: '静谧星尘',
    swatch: '#6f68d9',
    petalRgb: '196, 188, 250',
    glowRgb: '165, 180, 252',
  },
  {
    id: 'sky',
    name: '晴空蓝',
    hint: '澄澈海风',
    swatch: '#3b8fd9',
    petalRgb: '175, 218, 252',
    glowRgb: '125, 211, 252',
  },
  {
    id: 'mint',
    name: '薄荷青',
    hint: '若叶初晴',
    swatch: '#2ea889',
    petalRgb: '172, 236, 218',
    glowRgb: '110, 231, 183',
  },
  {
    id: 'amber',
    name: '琥珀橙',
    hint: '暖意日落',
    swatch: '#d97c43',
    petalRgb: '252, 204, 162',
    glowRgb: '253, 224, 140',
  },
];

export const PALETTE_IDS = new Set<string>(PALETTES.map((p) => p.id));

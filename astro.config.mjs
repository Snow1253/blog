// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { localAdminPlugin } from './src/admin/localAdminPlugin.mjs';

// https://astro.build/config
export default defineConfig({
  // 正式上线域名（用于 RSS 与友链本站信息）
  site: 'https://snowrain.pages.dev',
  vite: {
    plugins: [tailwindcss(), localAdminPlugin()],
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex],
    }),
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'one-dark-pro',
      },
      wrap: true,
    },
  },
});

// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { localAdminPlugin } from './src/admin/localAdminPlugin.mjs';

// https://astro.build/config
export default defineConfig({
  // 部署到线上后，请改成你的真实域名（用于 RSS 与 Sitemap）
  site: 'https://example.com',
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

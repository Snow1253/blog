# 项目交接文档（HANDOFF）

> 更新时间：2026-12-05
> 工作区：`c:\Users\27237\Documents\blog`
> 参考站点：`https://okutaabu.top/`（纯静态毛玻璃二次元博客 + Bento 首页 + 本地可视化控制台）

---

## 1. 技术栈

- **框架**：Astro `^7.4.14`（纯静态构建 `output: "static"`，`ClientRouter` 无刷新路由切换）
- **样式与排版**：Tailwind CSS v4（`tailwindcss` + `@tailwindcss/vite` `^4.3.5` + `@tailwindcss/typography` `^0.5.20`），中文字体使用本地分片包 `lxgw-wenkai-screen-webfont` `^1.7.0`（霞鹜文楷 Screen）
- **Markdown 与公式**：`@astrojs/markdown-remark` `^7.3.10` + `remark-math` + `rehype-katex` + `katex` `^0.19.1`；代码高亮使用内置 Shiki 双主题（`github-light` / `one-dark-pro`）
- **图标与内容**：`@lucide/astro` `^1.87.0`、`@astrojs/rss` `^4.0.20`；内容集合基于 Astro `glob` loader 管理 Markdown
- **本地后台接口（仅 `npm run dev`）**：基于 Vite `configureServer` 中间件（[src/admin/localAdminPlugin.mjs](file:///c:/Users/27237/Documents/blog/src/admin/localAdminPlugin.mjs)），使用 `gray-matter` `^4.0.3` 解析/生成文章与碎碎念 Frontmatter，后台实时预览使用 `marked` `^18.4.0`
- **运行环境**：Windows，Node `>=22.23.4`（当前 `v24.19.0`），尚未初始化 Git 仓库（无 `.git` 目录）

---

## 2. 目录结构

```text
c:\Users\27237\Documents\blog
├── astro.config.mjs                # Astro + Tailwind + KaTeX + localAdminPlugin 配置（site 目前为 https://example.com）
├── package.json                    # 依赖与脚本（dev / build / preview）
├── AGENTS.md                       # 本地规则（后台 dev server 启动方式与 Astro 文档索引）
├── public/
│   ├── avatar.svg / favicon.*      # 默认头像与站点图标
│   └── uploads/                    # 本地控制台上传的图片资源（当前含友链头像，壁纸图已被清空）
└── src/
    ├── about.md                    # 「关于」页「自我介绍」Markdown 正文（可在 /admin 编辑）
    ├── content.config.ts           # posts 与 moments Content Collections Schema
    ├── site.data.json              # 站点持久化配置 JSON（控制台读写此文件）
    ├── site.config.ts              # site.data.json 的 TypeScript 导出与默认值兜底
    ├── styles/
    │   └── global.css              # Tailwind v4 tokens、5 套配色主题变量、Bento 毛玻璃样式、prose 排版、弹幕动画
    ├── admin/
    │   ├── localAdminPlugin.mjs    # 开发态 /__admin_api/* 接口（config/posts/moments/assets/about/netease）
    │   └── adminClient.ts          # /admin 7 标签页客户端逻辑
    ├── utils/
    │   ├── activity.ts             # 汇总文章/碎碎念/照片墙，生成研究动态时间线与 53×7 贡献热力图
    │   ├── palettes.ts             # 5 套色调元信息（樱粉/星夜紫/晴空蓝/薄荷青/琥珀橙）
    │   └── posts.ts                # 已发布文章查询、标签计数、日期与字数阅读时间统计
    ├── layouts/
    │   └── BaseLayout.astro        # 全局固定壁纸、粒子画布、轻弹幕、防闪屏主题启动脚本、弹窗与挂件容器
    ├── components/
    │   ├── AmbientCanvas.astro     # 单画布樱花（日）/ 流萤（夜）粒子，随主题色调与后台/隐藏状态自动适应/暂停
    │   ├── Footer.astro            # 底部 Bento 状态条（实时时钟、已运行时长、RSS、Astro 徽标）
    │   ├── GiscusComments.astro    # GitHub Discussions 评论插槽
    │   ├── Hero.astro              # 保留的旧全屏扇页组件（当前首页未使用）
    │   ├── MascotWidget.astro      # 左下角轻量可换图看板娘挂件 + 快捷菜单气泡
    │   ├── MusicDock.astro         # 全站持久音乐播放器（支持本地 MP3、网易云网页链接解析、Meting 歌单、LRC 歌词）
    │   ├── Navbar.astro            # 顶部毛玻璃导航栏（8 栏目、控制台入口、搜索、主题设置、日夜切换、移动端 2 列菜单）
    │   ├── PageBanner.astro        # 封面横幅组件（当前文章详情页使用 size="post"）
    │   ├── PostCard.astro          # 首页文章横向/纯文字交替卡片
    │   ├── SearchModal.astro       # Ctrl+K / 搜索按钮毛玻璃弹窗（实时搜 /search.json）
    │   ├── Sidebar.astro           # 侧边栏组件（当前文章详情页使用目录，首页改用 Bento）
    │   ├── SocialLinks.astro       # 复用的社交图标栏（GitHub/B 站/邮箱/QQ 复制/微信复制/RSS）
    │   └── ThemeModal.astro        # 前台「主题设置」弹窗（跟随系统/日夜、5 套色调、粒子/弹幕偏好、恢复默认）
    └── pages/
        ├── index.astro             # okutaabu.top 同款 Bento 首页 + 最近更新文章列表
        ├── projects.astro          # /projects 项目展示页
        ├── archives.astro          # /archives 文章归档（搜索 + 标签筛选 + 时间轴/网格双视图）
        ├── photowall.astro         # /photowall 照片墙（分类筛选 + 大图灯箱）
        ├── music.astro             # /music 音乐馆（歌单列表 + 实时歌词，联动 MusicDock）
        ├── moments.astro           # /moments 碎碎念流（最新/最早排序切换）
        ├── friends.astro           # /friends 友链卡片网格 + 自助申请信息 + Giscus
        ├── about.astro             # /about「自我介绍 | 研究动态（53×7 热力图 + 动态时间线）」双标签页
        ├── admin.astro             # /admin 本地可视化控制台（生产静态构建自动锁闭写入能力）
        ├── rss.xml.ts              # /rss.xml RSS 2.0 订阅输出
        ├── search.json.ts          # /search.json 静态搜索索引
        └── posts/
            ├── index.astro         # /posts 重定向到 /archives
            └── [slug].astro        # 文章详情页（半屏封面横幅 + 正文 + Shiki/KaTeX + 粘性高亮目录 + 上下篇 + 评论）
```

---

## 3. 已完成功能

1. **视觉与性能重构**：改用樱粉主色 + 暖墨灰文字 + 霞鹜文楷 Screen 分片字体；采用克制的单画布樱花/流萤粒子、上限 5 条 CSS 硬件加速顶部弹幕、正文高不透明度可读卡片，解决卡顿问题。
2. **多色调与主题设置系统**：支持「樱粉 / 星夜紫 / 晴空蓝 / 薄荷青 / 琥珀橙」5 套色调实时无刷新切换（联动按钮、高亮、滚动条与粒子颜色）；前台支持「跟随系统 / 日间 / 夜间」及本地特效开关；`/admin` 可设置全站默认色调。
3. **Bento 首页与二级页面体系**：完成参考 `okutaabu.top` 的 Bento 首页仪表盘（搜索胶囊、名片统计卡、旋转封面音乐卡、打字机签名/歌词条、精选文章轮播、照片墙入口、碎碎念轮播、日夜切换卡）、照片墙灯箱、项目页、音乐馆、归档「时间轴 / 网格」双视图、碎碎念排序、以及底部实时时钟与建站运行时长。
4. **「关于」页研究动态**：完成「自我介绍 | 研究动态（`?tab=activity`）」切换，自动汇总全站文章、碎碎念与照片墙生成 53 周 × 7 天（371 格）GitHub 风格年度贡献热力图与纵向动态时间线。
5. **网易云音乐接入（方案 A + B）**：
   - 前端 `MusicDock` 自动兼容直接填入网易云网页链接（如配置中已填的 `https://music.163.com/#/song?id=4937357`《夜の向日葵》），自动拉取封面、MP3 播放流与滚动歌词，支持跳过无权限曲目并同步歌词到首页与 `/music`。
   - 支持填入网易云歌单 ID/链接，通过内置主/备 Meting 公共节点同步歌单（可自定义 Meting 接口地址）。
   - `/admin` 新增 `POST /__admin_api/netease`，可一键粘贴网易云单曲/歌单链接自动抓取信息并提示 VIP 限制。
6. **本地控制台 `/admin`**：支持站点设置、文章 Markdown 编辑预览、碎碎念、照片墙、项目、关于页（`src/about.md`）、本地素材库（`public/uploads/`）7 个标签页；支持每条友链独立上传/预览头像、文章与碎碎念发布时间一键「当前时间」。
7. **构建与最近测试情况**：最近一次 `npm run build` 正常通过（`10 page(s) built`）；最近一轮浏览器端验证覆盖了 5 套色调切换、`/about?tab=activity` 热力图、网易云《夜の向日葵》封面与推流播放、`/music` 切页续播及 `/admin` 网易云单曲导入（注：当时 `src/content/posts/` 与 `src/content/moments/` 为空，有内容时的文章详情页/热力图高亮效果在早期有示例文章阶段验证过）。

---

## 4. 尚未解决的 Bug / 已知限制与待配置项

1. **已配置壁纸文件缺失（会产生 404）**：[src/site.data.json](file:///c:/Users/27237/Documents/blog/src/site.data.json) 中 `wallpaperDay`（`/uploads/Tutorial_00002_-mx966d2h.png`）与 `wallpaperNight`（`/uploads/艾玛-mx93xwvo.jpg`）对应的文件已在操作素材库时被删除，`public/uploads/` 目前仅剩友链头像 `Image_1792824458147_465-mx9vq3f6.jpg`，导致页面访问出现这两个图片 `404` 并回退为渐变底色。需在 `/admin` 素材库重新上传日/夜壁纸并保存配置。
2. **内容目录当前为空**：用户已清理示例文章与碎碎念，目前 `src/content/posts/`、`src/content/moments/`、照片墙与项目列表均为空，`npm run build` 会产生正常的 `glob-loader` 空目录警告，研究动态热力图当前显示 `0 contributions`。
3. **网易云 VIP / 版权受限曲目限制**：基于纯静态外链与公共 Meting 接口实现，免费歌曲（如《夜の向日葵》）可正常播放全曲，VIP/付费曲目受网易云平台权限限制只能试听片段或被跳过；公共 Meting 节点在极少数情况下可能存在波动。
4. **未接入线上评论与域名配置**：[astro.config.mjs](file:///c:/Users/27237/Documents/blog/astro.config.mjs) 中 `site` 仍为占位值 `https://example.com`；Giscus 评论参数、部分社交账号、站点 SEO 描述与个人签名（`motto`）尚未填写；尚未执行 `git init` 与线上平台部署。
5. **代码清理余留**：[src/components/Hero.astro](file:///c:/Users/27237/Documents/blog/src/components/Hero.astro) 和 [src/components/PageBanner.astro](file:///c:/Users/27237/Documents/blog/src/components/PageBanner.astro) 的 `size="page"` 分支目前仅有前者未启用、后者仅被文章详情页使用 `size="post"`；`dist/` 产出物在每次重构后建议部署前重新执行 `npm run build`。

---

## 5. 最近修改的文件

- **网易云接入与音乐引擎**：
  - [src/components/MusicDock.astro](file:///c:/Users/27237/Documents/blog/src/components/MusicDock.astro)
  - [src/admin/localAdminPlugin.mjs](file:///c:/Users/27237/Documents/blog/src/admin/localAdminPlugin.mjs)
  - [src/pages/index.astro](file:///c:/Users/27237/Documents/blog/src/pages/index.astro)
  - [src/pages/music.astro](file:///c:/Users/27237/Documents/blog/src/pages/music.astro)
  - [src/site.config.ts](file:///c:/Users/27237/Documents/blog/src/site.config.ts)
- **研究动态（热力图与时间线）**：
  - [src/utils/activity.ts](file:///c:/Users/27237/Documents/blog/src/utils/activity.ts)
  - [src/pages/about.astro](file:///c:/Users/27237/Documents/blog/src/pages/about.astro)
- **多色调与主题设置弹窗**：
  - [src/utils/palettes.ts](file:///c:/Users/27237/Documents/blog/src/utils/palettes.ts)
  - [src/styles/global.css](file:///c:/Users/27237/Documents/blog/src/styles/global.css)
  - [src/components/ThemeModal.astro](file:///c:/Users/27237/Documents/blog/src/components/ThemeModal.astro)
  - [src/components/AmbientCanvas.astro](file:///c:/Users/27237/Documents/blog/src/components/AmbientCanvas.astro)
  - [src/components/Navbar.astro](file:///c:/Users/27237/Documents/blog/src/components/Navbar.astro)
  - [src/components/MascotWidget.astro](file:///c:/Users/27237/Documents/blog/src/components/MascotWidget.astro)
  - [src/layouts/BaseLayout.astro](file:///c:/Users/27237/Documents/blog/src/layouts/BaseLayout.astro)
- **控制台界面与交互**：
  - [src/pages/admin.astro](file:///c:/Users/27237/Documents/blog/src/pages/admin.astro)
  - [src/admin/adminClient.ts](file:///c:/Users/27237/Documents/blog/src/admin/adminClient.ts)

---

## 6. 下一步计划

1. **补齐素材与个人内容**：
   - 打开本地控制台（`http://localhost:4321/admin`，后台进程 `task-989` 当前正在运行开发服务器），在「素材库」上传白天/夜间插画壁纸并点「设为日间壁纸 / 夜间壁纸」保存，消除缺失图片 404。
   - 在「站点设置」完善 SEO 描述、社交账号、Giscus 评论仓库参数，以及可选绑定网易云歌单 ID / 导入更多歌曲。
   - 发布首批正式文章、碎碎念、照片墙和项目卡片，同时在有实际文章的情况下复验文章详情页（[[slug].astro](file:///c:/Users/27237/Documents/blog/src/pages/posts/[slug].astro)）与「研究动态」点亮后的时间线效果。
2. **线上部署准备**：
   - 将 [astro.config.mjs](file:///c:/Users/27237/Documents/blog/astro.config.mjs) 的 `site` 改为正式域名，运行 `npm run build` 确认静态产物正常。
   - 如需要比公共 Meting 更稳定的歌单代理，可为 Cloudflare Pages / Vercel 部署一个轻量 Serverless 接口并填入 `/admin` 的「Meting API 地址」。
   - 在根目录初始化 Git（`git init`），推送到 GitHub 后绑定 Cloudflare Pages 或 Vercel（构建命令 `npm run build`，输出目录 `dist`）上线。

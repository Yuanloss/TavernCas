# TavernCas · Vue3 重构 + 云端数据/更新/登录评分留言 方案

> 版本：v1（待评审）· 日期：2026-11-30
> 前置结论：`58.87.104.12`（miniseek.site）当前只开了 SSH（22），80/443 未起，属全新部署（已补充实测，见 §12）。

---

## 0. 现状与目标

### 现状
- 客户端：Electron 45 + Node SEA（单文件 exe / 绿色版 / 桌面版），本地 `tools/serve.mjs` 起 `127.0.0.1:5178`
- 前端：原生 HTML/CSS/JS（`web/`，`app.js` 约 2000 行，另有 `patch/lists/mechanics/panel/shell`）
- 数据：JSON 快照（`data/snapshots/v1|v2/cards.json`）+ `data/images/*.webp`（约 2382 张）+ `data/meta/*.json`
- 构建：`tools/*.py` 抓取/构建，`build-desktop/package/build-exe/build-standalone` 打包

### 目标
1. 用 **Vue 3** 重构前端，统一设计系统，优化样式、加载体验（感知性能）与交互逻辑
2. 数据上云：服务器托管卡牌数据/图片，客户端按需/增量更新
3. **数据更新** 与 **软件版本更新** 双通道，客户端自动检测/下载
4. **个人登录**，卡牌**评分**与**留言**（评论）云端存储、多端同步

---

## 1. 总体架构

```
┌────────────────────────── 客户端 ──────────────────────────┐
│  Vue 3 SPA (Vite)                                          │
│  ├─ 离线可用：卡牌数据/图片本地缓存 + IndexedDB + SW          │
│  ├─ Electron 壳（桌面版） 或 浏览器/PWA（网页版）              │
│  └─ 登录态：Electron safeStorage / 浏览器 HttpOnly Cookie    │
└──────────────┬────────────────────────────────────────────┘
               │ HTTPS (REST/JSON)
┌──────────────▼────────────────────────────────────────────┐
│  边缘：Cloudflare（可选，CDN + 图片缓存 + WAF）              │
│  Nginx (miniseek.site, 443 TLS)                            │
│   ├─ /api/*      → API 服务 (Node/Fastify)                  │
│   ├─ /assets/*   → 静态前端 + 卡图（immutable 缓存）          │
│   └─ /releases/* → 客户端安装包 / 数据包（下载）              │
│  API 服务 (Node 20 + Fastify + TypeScript)                  │
│   ├─ PostgreSQL 16（用户/评分/留言/版本/元数据）              │
│   ├─ Redis（会话/限流/聚合缓存，可选）                        │
│   ├─ MinIO 或本地卷（卡图对象存储）                          │
│   └─ 后台任务（数据发布、聚合、备份）                         │
└────────────────────────────────────────────────────────────┘
```

关键决策：
- **一份前端，多端运行**：Vue3 SPA 同时用于网页版和 Electron 桌面版，避免两套 UI。
- **数据本地优先**：卡牌数据和卡图在客户端有本地缓存，离线仍可浏览；云端仅提供“更新”和“社交”能力。
- **服务端只存社交与版本元数据**，卡牌数据以“内容寻址数据包”形式分发（见 §5），减少 API 复杂度。

---

## 2. Vue 3 前端重构

### 2.1 技术栈
- Vue 3 (`<script setup>`) + TypeScript + Vite
- 状态：Pinia；路由：Vue Router；请求：TanStack Query（缓存/失效/乐观更新）
- UI：自定义设计系统（CSS Variables + 可选 UnoCSS/Tailwind）；组件库不强依赖，保证暗色主题与炉石视觉风格
- 虚拟列表：`vue-virtual-scroller`（卡牌网格、留言列表）
- 图片：IntersectionObserver 懒加载 + `loading=lazy` + 渐进占位 + WebP 分级（缩略图/大图/金色）

### 2.2 目录结构（示意）
```
src/
  main.ts
  app.vue
  router/index.ts          # 资料库 / 补丁 / 清单 / 机制 / 投屏 / 关于 / 设置
  stores/                  # cards, filters, compare, notes, auth, update, settings
  composables/             # useFilters, useVirtualGrid, useImageLoader, useHotkeys
  api/                     # 类型化 API 客户端（auth/data/social/update）
  components/
    cards/  filters/  drawer/  compare/  social/  common/
  styles/                  # tokens.css, base.css, themes.css
  views/
```

### 2.3 状态与筛选逻辑重构（对齐现有功能）
- 现有筛选状态全部收进 `filters` store：`tab/tier/size/kind/race(多选)/keyword(可折叠)/mode/change/sort/q/notesOnly`
- 用 `URLSearchParams` 序列化筛选 → 可分享/收藏筛选条件（现在只有 `?q=`、`?card=`、`?compare=`、`?version=`，扩展为全量）
- 派生状态用 `computed`：当前页签、可用筛选器（含“0 也显示”的按钮）、显示数量、去重
- 对比：`compare` store，最多 7 张，选卡模式、完成/关闭清空逻辑照搬（已修过的行为）

### 2.4 样式与视觉
- 设计 Token：颜色/圆角/阴影/间距/字号统一成 CSS Variables，暗色为默认主题，亮色可选
- 炉石风格：金色/羊皮纸质感、卡牌圆角、种族徽章（复用现有 emblem）、星级图标
- 响应式：移动端（手机网页版）与桌面端（Electron）共用布局，断点调整抽屉/侧栏
- 无障碍：键盘导航、焦点环、`aria-label`、对比度

### 2.5 加载体验 / 感知性能
- 首屏：骨架屏 + 关键数据（快照 manifest + 首页卡牌索引）优先，其余懒加载
- 卡图：缩略图 WebP（~200px）先行，点开详情再加载大图/金色图；失败回退占位
- 虚拟滚动：几百张卡不一次渲染全部 DOM
- Service Worker / 本地缓存：卡图 immutable 缓存（内容哈希 URL），二次访问秒开
- 交互反馈：点击→立即 UI 更新，后台请求幂等；评分/留言做乐观更新+失败回滚
- 快捷键保留：`/` 搜索、`←→` 切卡、`G` 金色、`C` 对比、`Esc` 关闭

### 2.6 交互逻辑优化点（对应已知痛点）
- 版本切换：数据版本作为一级选择器，切换时整页数据源原子替换、状态重置（已修逻辑迁入）
- 金色：`hasGold` 由数据包提供，按钮“无金色”禁用（不再依赖 `imageGold` 字段）
- 移除/时空扭曲池隔离：池归属字段显式化（`pool: standard|timewarp|buddy|removed`），筛选不再靠“章节名里含时空扭曲”这类字符串判断

---

## 3. 服务器部署（58.87.104.12 / miniseek.site）

### 3.1 环境
- Linux（建议 Debian 12 / Ubuntu 22.04）
- Docker + Docker Compose（一键起环境）
- DNS：`miniseek.site` 与 `api.miniseek.site` 指向 58.87.104.12（需确认域名解析）
- TLS：Let's Encrypt（certbot 或 Caddy 自动 HTTPS）

### 3.2 Docker Compose 服务
```
services:
  nginx / caddy     # 443 终止 + 反代 + 静态
  api               # Node/Fastify
  postgres          # 16
  redis             # 可选
  minio             # 卡图对象存储（可选，也可用本地卷 + nginx 直出）
  update-checker    # 版本/数据 manifest 生成（也可并入 api）
```
- 数据卷：`pg_data`、`minio_data`、`assets`（卡图/数据包/releases）
- 端口只暴露 80/443；SSH 限制来源

### 3.3 运维
- 备份：Postgres `pg_dump` + 卡图/数据包 `restic` 到对象存储，每日
- 监控：Uptime Kuma + 日志（Loki/Grafana 可选）
- 安全基线：`fail2ban`、防火墙仅 22/80/443、SSH 密钥登录、禁 root 密码

---

## 4. 数据模型（服务端）

### 4.1 用户与认证
```
users(id, username, email, password_hash, avatar, role, status, created_at, updated_at)
refresh_tokens(id, user_id, token_hash, expires_at, revoked)
```
- 密码：Argon2id；登录：邮箱/用户名 + 密码，或第三方 OAuth（GitHub / 微信 / Apple，可选）
- 会话：JWT（短时 access）+ 刷新令牌（HttpOnly Cookie 或 Electron safeStorage 存储）
- 角色：`user` / `admin`（管理员可审核留言、发布数据、封禁）

### 4.2 评分
```
card_ratings(user_id, card_id, version, score TINYINT 1..5, updated_at, PRIMARY KEY(user_id, card_id))
card_rating_stats(card_id, version, avg, count, s1..s5)   # 物化聚合
```
- 一人一卡一版本一个评分，后写覆盖
- 卡牌详情显示：我的评分 + 全站平均分/人数/分布

### 4.3 留言（评论）
```
card_comments(id, user_id, card_id, version, parent_id, content, status, created_at, updated_at)
  status: pending | published | hidden | deleted
```
- 支持楼中楼（`parent_id`），Markdown 子集或纯文本 + 表情
- 敏感词/审核：先发后审或先审后发（可配置）；管理员可隐藏/删除
- 举报：`comment_reports(...)`

### 4.4 数据与版本
```
data_releases(id, data_version, patch, season, released_at, manifest_url, size_bytes, sha256, note, channel)
app_releases(id, app_version, platform, url, sha256, size_bytes, changelog, min_data_version, force, released_at)
```

---

## 5. 数据更新 与 软件版本更新

### 5.1 数据包（内容寻址 + 增量）
- 服务端发布：`data/releases/<data_version>/`
  - `manifest.json`：卡牌/图片文件清单（路径 → sha256、size）
  - 文件按内容哈希存（`objects/ab/cdef…`），同名文件跨版本复用
- 客户端更新流程：
  1. 拉 `/api/update/data/check?current=<v>` → 返回目标版本、清单差异、`latest` 下载 URL
  2. 只下载缺失/变化的文件（增量），校验 sha256，原子切换（下载到临时目录→整体替换）
  3. 图片可选：桌面版/离线版全量，网页版按需下载（懒加载缺图时单独拉）
- 断点续传 + 重试；`data_version` 与软件版本解耦

### 5.2 软件版本更新
- Electron：`electron-updater`（NSIS/自解压），发布到 `/releases/latest.yml`（或 GitHub Releases 作回退）
- 网页/PWA：Service Worker 更新 + 版本号强刷
- 策略：`min_data_version`（数据 schema 兼容下限）、`force`（重大更新强制）、`channel`（stable/beta）
- 客户端“设置 → 关于/更新中心”展示：当前/最新数据版本、软件版本、更新日志、手动检查/下载进度

### 5.3 发布流水线（CI）
- GitHub Actions 或本地脚本：
  1. `tools/*.py` 构建快照 → 生成 `data_release` + 清单 + 增量
  2. `rsync/scp` 上传到服务器 `assets/`，调用管理 API `POST /api/admin/data/publish`
  3. 构建 Electron 包 → 上传 releases → `POST /api/admin/app/publish`
- 全部原子切换（先传文件后切 manifest 指针），失败回滚

---

## 6. API 设计（REST，JSON）

```
# 数据/版本（匿名）
GET  /api/update/data/check?current=<v>
GET  /api/update/data/<v>/manifest.json
GET  /api/update/app/check?platform=win&channel=stable
GET  /assets/...                  # 卡图/数据包（静态）

# 认证
POST /api/auth/register
POST /api/auth/login
POST /api/auth/refresh
POST /api/auth/logout
GET  /api/auth/me

# 评分
GET  /api/cards/:id/rating        # 我的 + 聚合
PUT  /api/cards/:id/rating        # 登录后
DELETE /api/cards/:id/rating

# 留言
GET  /api/cards/:id/comments?cursor=
POST /api/cards/:id/comments
PATCH/DELETE /api/comments/:id
POST /api/comments/:id/report

# 个人中心
GET  /api/me/rated                # 我评分过的卡（含“仅看已评”）
GET  /api/me/comments

# 管理（admin）
POST /api/admin/data/publish
POST /api/admin/app/publish
GET  /api/admin/comments?status=
```

统一响应：`{ ok, data, error{code,message} }`；分页用 cursor；版本字段贯穿评分/留言（不同赛季评分独立）。

---

## 7. 离线与同步

- 卡牌浏览：完全离线可用（本地缓存）
- 评分/留言：需要登录；离线时进入本地 outbox，联网后批量提交（幂等键），冲突“后写覆盖”
- 登录态：Electron 用 `safeStorage` 存刷新令牌；网页用 HttpOnly Cookie
- 缓存分层：SW（前端/卡图）→ IndexedDB（卡牌 JSON/索引）→ 本地文件（Electron 数据目录）

---

## 8. 安全

- 传输：全站 HTTPS；图片/数据包也可加 sha256 校验
- 认证：Argon2id + JWT + 刷新令牌轮换 + 注销撤销
- 输入：Zod 校验、SQL 用 ORM 参数化、XSS 转义（评论纯文本）、CSP、CORS 白名单
- 限流：登录/注册/评论/评分限流（Redis 令牌桶）
- 审核：留言状态机 + 管理员后台；举报
- 合规：用户数据可导出/删除（PIPL 合规）；隐私政策/用户协议页
- 备份与恢复演练

---

## 9. 迁移阶段与里程碑

| 阶段 | 内容 | 产出 | 预估 |
|---|---|---|---|
| P0 基础设施 | 服务器装环境、Docker、Nginx+TLS、域名 | 能访问 `https://api.miniseek.site` | 0.5–1 天 |
| P1 Vue3 骨架 | 迁移路由/布局/设计系统，先静态壳 | 可运行的空前端 | 2–3 天 |
| P2 核心资料库 | 卡牌网格/筛选/详情/对比/版本切换迁移 | 与现功能对齐 | 4–6 天 |
| P3 数据上云 | 数据发布流水线 + 客户端增量更新 | 数据/图片从服务器拉取 | 2–3 天 |
| P4 登录/评分/留言 | 后端 auth + social + 前端接入 + 审核 | 可注册登录评分留言 | 3–4 天 |
| P5 软件更新 | electron-updater + 更新中心 + 发布 | 桌面版自动更新 | 1–2 天 |
| P6 打磨 | 性能/无障碍/暗色/移动端、备份监控 | 可对外 | 2–3 天 |

（单人力，约 3–4 周；可并行压缩）

---

## 10. 需要你确认的信息

1. **服务器 SSH 登录方式**（目前 22 端口可达，但我没有凭据）：用户名/密钥，用于我直接部署
2. **域名 DNS**：`miniseek.site` 是否已解析到 58.87.104.12？子域名 `api.` 是否加？
3. **登录方式**：仅邮箱密码，还是也要微信/GitHub 等 OAuth？
4. **网页版还是仅桌面版**：决定是否要 PWA + 移动端布局优先级
5. **数据发布权限**：数据抓取/构建继续在本地做，还是搬到服务器上定时跑？
6. **数据库偏好**：PostgreSQL（推荐）可否？
7. **图片存储**：服务器本地磁盘够不够（当前卡图约 120 MB，后续赛季增长）？是否上对象存储/CDN？

---

## 11. 风险与决策点

- 服务器带宽：卡图全量首次下载对带宽有压力 → 增量 + CDN 缓解
- Electron 自动更新需要代码签名证书（否则 Windows SmartScreen 继续拦截）→ 可选购买
- 单点服务器可用性 → 备份 + 监控；可后续加冗余
- 评论合规/审核成本 → 先做“先发后审 + 举报”

---

## 12. 服务器现状（2026-11-30 实测，Tencent / 58.87.104.12）

SSH：`ubuntu@58.87.104.12`，密钥登录，**sudo 免密可用**（便于自动化部署）。

### 硬件与系统
| 项 | 值 |
|---|---|
| 系统 | Ubuntu 24.04.4 LTS（x86_64，内核 6.8） |
| CPU | 2 vCPU |
| 内存 | 1.9 GiB（当前用 897 Mi，可用约 1.0 GiB） |
| 磁盘 | / 50G，已用 24G，剩 24G（50%） |
| 负载 | 低（0.04） |

### 已装软件
- Node v22.23.2、npm 10.9.8、pnpm 11.24.0、Python 3.12、git 2.43、certbot 2.9
- Docker 29.9（active），但 `ubuntu` 不在 docker 组，需 `sudo docker`
- **未装**：nginx、PostgreSQL、Redis、SQLite CLI、Caddy

### 已在运行的服务（不要动）
- Docker 容器：`napcat`（端口 6099，QQ 机器人框架）、`astrbot`（端口 6185，机器人）
- 主机进程：`frps`（7000/18082，FRP 服务端）、`ss-server`（8388，Shadowsocks）、`privoxy`（8118）
- 结论：这台机已在跑代理/机器人，**80/443 空闲**，我们只占用 80/443 + 内部端口

### 域名
- `miniseek.site` 已解析到 58.87.104.12 ✅
- `api.miniseek.site` 未解析 ❌（需加 A 记录，或直接用 `miniseek.site/api/*` 免配子域）

### 对方案的调整（适配 2G 小机）
1. **数据库改用 SQLite（WAL）起步**：登录/评分/留言是小流量，单 Node 进程 + SQLite 零额外内存，等用户量上来再迁 Postgres（预留迁移脚本）。
2. **去掉 Redis/MinIO**：限流用内存计数；卡图/数据包用 nginx 直出本地磁盘 + `immutable` 缓存。
3. **不用 Docker 跑我们的服务**（避免和现有 bot 抢内存），Node API 用 systemd/pm2 常驻，Postgres 若后续需要再容器化。
4. **nginx + certbot**：443 终止 + 反代到 127.0.0.1 内网端口。

### 合规提醒（待确认）
- 若该机是**腾讯云大陆地域**，80/443 对外提供网站服务可能需要 **ICP 备案**；若是香港/海外地域则无需。请确认地域，避免部署后域名被拦。

### 待你确认
1. 服务器地域（大陆需备案？）
2. 用 `miniseek.site/api/*`（免子域）还是加 `api.miniseek.site` A 记录？
3. 数据库按上面建议用 SQLite 起步，还是坚持 Postgres？

---

## 13. 已确认的需求（2026-11-30 二次评审）

| 项 | 决定 |
|---|---|
| 登录方式 | 邮箱 + 密码（暂无 OAuth） |
| 游客 | 可正常使用、可看他人评分与留言；**写操作（评分/留言/反馈）需登录** |
| 客户端 | **先桌面版（Electron）**，网页版/PWA 后置 |
| 数据抓取/构建 | 继续本地跑，成品上传服务器分发 |
| 数据库 | SQLite（WAL）起步，预留 Postgres 迁移 |
| 反馈意见 | 新增：用户提交 → 管理员查看/处理 |
| 超级管理员 | 给你一个 super_admin；可删评论、删账号、处理数据、任命/撤销管理员 |

---

## 14. 权限与后台设计

### 14.1 角色
```
role: user | admin | super_admin
```
| 能力 | user | admin | super_admin |
|---|:-:|:-:|:-:|
| 浏览 / 评分 / 留言 / 反馈 | ✅ | ✅ | ✅ |
| 删除任意评论 | | ✅ | ✅ |
| 处理反馈（改状态/回复） | | ✅ | ✅ |
| 删除账号 | | ✅ | ✅ |
| 发布数据 / 软件版本 | | ✅ | ✅ |
| 任命 / 撤销 admin | | | ✅ |
| 查看全部用户、封禁 | | ✅ | ✅ |
| 转移 super_admin（可选） | | | ✅ |

- 实现：`users.role`；权限用中间件 `requireAuth` / `requireAdmin` / `requireSuper`
- 后端对“删除账号”做软删除（`status: deleted`），评分/留言关联记录保留但匿名化
- 操作日志：`admin_logs(id, admin_id, action, target, detail, created_at)`，超级管理员可审计

### 14.2 反馈意见
```
feedback(id, user_id NULL, contact, category, content, status, admin_note, created_at, updated_at)
  status: new | processing | resolved | closed
```
- 入口：客户端“反馈意见”（可选匿名，留联系方式）
- 管理员后台：列表、按状态筛选、改状态、写处理备注、回复（可选站内信或邮件）
- 分类：数据错误 / 卡图缺失 / 功能建议 / 其它

### 14.3 管理后台
- 桌面版内“管理”入口：仅 `admin`/`super_admin` 可见（前端按角色渲染 + 后端强校验）
- 模块：评论审核、反馈处理、用户管理（删号/封禁）、数据/版本发布、操作日志
- 另提供一个轻量 Web 管理页（后置，可选），走同一 API

---

## 15. 关于 ICP 备案的答复**结论：数据更新（客户端走 HTTPS API 下载数据）也属于“对公网提供互联网信息服务”。若服务器在腾讯云大陆地域，原则上同样需要 ICP 备案，不因“不是网页”而豁免。**

几点事实与建议：

1. **判定依据**：大陆云厂商要求通过 80/443 对公网提供 HTTP(S) 服务需备案；接口/API 也在监管范围内，且未备案域名可能被厂商拦截或封禁。
2. **三个选择**：
   - A. 大陆机 + 先备案（周期较长，需主体材料）
   - B. 换**香港/海外地域**的轻量服务器做 API（免备案，延迟略增）
   - C. 暂不公网：桌面版继续本地数据，登录/评分/留言先本地单机或延后；等要做网页版时再备案
3. **建议**：既然“先桌面版、网页版后续”，可以——
   - 短期内：桌面版直连服务器 API（若确认是大陆机，先走 B 或至少了解厂商是否会拦）
   - 等确定要做网页版时，再一次性办备案（届时“数据更新 + 网页”一起覆盖）
4. **先帮我确认地域**：腾讯云控制台 → 该实例的“地域”（如广州/上海=大陆；香港=境外）。这一步定了，我按 A/B 往下部署。

> 补充：若最终走大陆备案，域名主体需与你实名信息一致；备案期间服务可先用“非 80/443 端口 + 已备案次级域名/内网”过渡，但最稳妥还是按 B 或先备案。

---

## 16. 调整后的里程碑（桌面版优先）

| 阶段 | 内容 | 产出 |
|---|---|---|
| P0 服务器环境 | nginx + TLS + Node API + SQLite，`miniseek.site/api/*` | 接口可访问 |
| P1 Vue3 骨架 | 路由/布局/设计系统（桌面版） | 可运行空前端 |
| P2 资料库核心 | 卡牌网格/筛选/详情/对比/版本切换 | 与现功能对齐 |
| P3 数据上云 | 发布流水线 + 客户端增量更新 | 数据/图片服务器拉取 |
| P4 登录/评分/留言 | 邮箱注册登录、公开读+登录写、反馈、admin 后台 | 完整社交 |
| P5 软件更新 | electron-updater + 更新中心 | 桌面版自动更新 |
| P6 打磨 | 性能/无障碍/暗色、备份监控 | 可对外 |

单人力约 **3–4 周**（桌面版优先，网页版后置）。

---

## 17. 传输方案（最终决定：先直连 IP，不用域名）

- 客户端桌面版直连：`https://58.87.104.12:8443`
- 端口 **8443**（避开腾讯云对未备案域名 80/443 的自动拦截）
- TLS：自签名证书（IP 无法签 Let's Encrypt）；**证书公钥打包进桌面版并固定（cert pinning）**，登录密码仍走加密通道
- 服务端：nginx 监听 8443 → 反代 Node API（127.0.0.1:8787）；卡图/数据包由 nginx 直出
- 之后迁移：备案/域名下来后，同一套服务切到 `https://api.miniseek.site`（443），只改客户端 base URL 配置
- 风险提示：IP 直连 + 自签证书的桌面版，Windows 不拦截（Electron 内置信任自签），但后续若做网页版仍需域名 + 备案

### 服务端目录（/opt/taverncas）
```
/opt/taverncas/
  api/          # Node/Fastify 应用
  data/app.db   # SQLite
  assets/       # 卡图 / 数据包 / releases
  cert/         # 自签证书与私钥
```

### P0 部署进度（2026-11-30）
- ✅ nginx 1.24 已安装，`/etc/nginx/sites-available/taverncas` 监听 **8443 ssl**
- ✅ 自签证书（SAN=IP:58.87.104.12）生成于 `/opt/taverncas/cert/`
- ✅ Node API（Fastify 5 + `node:sqlite`）运行在 `127.0.0.1:8787`，systemd 服务 `taverncas-api`
- ✅ 本机验证：`https://127.0.0.1:8443/api/health` 与 `/api/meta` 正常
- ⏳ **待办：腾讯云控制台安全组放行 TCP 8443**（当前外网访问被拦截）
- 现有 napcat / astrbot / frps / ss / privoxy 均未改动

### 当前进度（2026-11-30）
- ✅ 外网访问验证：`https://58.87.104.12:8443/api/health` 正常（9443 备用也通）
- ✅ API 0.1.0 已实现并部署：
  - 认证：注册/登录/刷新/登出/改密/me（scrypt + HS256 JWT + 刷新令牌轮换）
  - 评分：公开读聚合（平均/人数/分布），登录写（一人一卡一版本一分）
  - 留言：公开读、登录写、作者/管理员删除、楼中楼
  - 反馈：公开提交，管理员列表/改状态/备注
  - 管理：用户列表、角色调整（super_admin）、封禁/软删除、评论管理、操作日志
  - 更新：`/api/update/meta`、`/api/update/data/check`、`/api/update/app/check`（数据/版本发布接口待接）
- ✅ 超级管理员已创建（邮箱 `admin@miniseek.site`，密码见对话；请在客户端接入后尽快改密）
- 待办：Vue3 前端（P1/P2）、数据发布流水线（P3）、桌面版自动更新（P5）

### Vue3 首版（web-next/）
- 技术栈：Vue 3 + TypeScript + Vite + Pinia + Vue Router（hash 路由，便于 Electron 加载）
- 已实现：资料库（9 个页签、搜索/星级/种族/关键词筛选、排序）、卡牌详情抽屉（大图/金色切换/关键词/画师）、版本切换（S15/S14）、登录/注册、评分（公开读+登录写）、留言（公开读/登录写/删除）、反馈提交
- 已实现（高频）：对比（最多 7 张，横向表格，显示旧版数值/描述差异）、笔记（自动保存、卡片角标、仅看有笔记筛选）
- 已实现（页面）：补丁说明（概览/统计/分区导航/732 张预览卡/改动前后对照）、版本清单（新增/调整/移除/回归，勾选导出 MD/ZIP）、机制（16 个机制、271 张相关卡，点击跳资料库）
- 已实现（管理后台）：反馈处理（状态/备注）、评论审核删除、用户管理（角色/封禁/删除，super_admin 授权）、操作日志，入口按角色显示
- 已实现（Electron 集成）：内置服务新增 `/next/` 入口，桌面端默认加载 Vue 版（缺构建产物回退旧版）；`cloud-cert.pem` 指纹固定，登录/评分/留言在桌面端可用；standalone 内嵌 `web/next` 与证书
- 运行：先 `node tools/serve.mjs`（5178 本地数据），再 `cd web-next && npm run dev`（5179）
- 待接：对比、笔记、补丁页/机制/清单/投屏、管理后台、Electron 打包集成、数据发布与自动更新

# TavernCas

> 炉石传说·酒馆战棋 卡牌资料库 / 版本对比 / 补丁说明 / OBS 投屏工具。

TavernCas 把「当前赛季卡池 + 下个版本预览 + 被移除卡 + 时空扭曲 + 伙伴池 + 补丁改动」整合到一个桌面应用里：按等级、种族、关键词、改动状态筛选卡牌，查看改动前后的卡图与文字，写评分批注，导出素材，并直接用于 OBS 直播投屏。

**项目地址：** https://github.com/Yuanloss/TavernCas  
**作者：** [Yuanloss](https://github.com/Yuanloss)  
**哔哩哔哩：** https://space.bilibili.com/296879856  
**开源协议：** [MIT License](LICENSE)

---

## 开源声明

本项目是开源的，代码托管在 GitHub：

- 仓库：https://github.com/Yuanloss/TavernCas
- 协议：**MIT License**
- 你可以自由使用、修改、分发代码，保留版权与许可声明即可
- 卡牌名称、卡图、公告内容版权归暴雪娱乐所有，不随 MIT 协议授权

如果这个项目对你有帮助，欢迎 Star、提 Issue 或 PR。

---

## 功能

### 卡牌浏览

- 分类：英雄 · 随从 · 酒馆法术 · 法术 · 时空扭曲 · 饰品 · 伙伴 · 奖励 · 畸变
- 筛选：等级、种族、关键词、单双打、大小 / 类别、改动状态
- 时空扭曲支持「移除 / 新增 / 回归 / 改动」筛选
- 搜索卡名与描述（`/` 聚焦）

### 卡牌详情

- 卡图、星级、身材、种族、关键词、完整描述
- 金色卡图切换（`G`）、大图查看（`B`）
- 改动前后卡图/文字对照
- 评级与批注，本地保存
- 上一张 / 下一张快速翻卡

### 对比与版本

- 最多 7 张卡的对比组
- 新增 / 调整 / 移除 / 回归清单
- 当前版本 vs 基准版本差异
- 版本快照切换

### 导出

- 当前卡 / 当前筛选 / 对比组 / 评分批注：
  - Word（带图，普通/金色可同时勾选）
  - TXT
  - PNG / 图片 ZIP
- 版本清单：Word（带图）、图片 ZIP
- 导出前确认大文件，进度可见

### 投屏 / 直播

- OBS 浏览器源，透明底卡面
- 筛选结果投屏、单张投屏、自定义投屏卡牌集
- 卡牌集支持增删、排序、仅推送、打开投屏
- 投屏弹层可再次点击「投屏中 / 仅推送中」关闭投屏

### 社区

- 交流广场：攻略 / 阵容 / 提问 / 闲聊
- 帖子、评论、回复、点赞
- 卡牌评分、留言、回复、点赞
- 云端账号；游客可浏览

### 更新

- 顶栏「更新」按钮
- 检查软件与数据版本
- **app-core 增量更新**：日常软件更新约 2 MB，不再重复下载 266 MB 整包
- 数据按文件 sha256 增量同步，只补缺失/损坏文件
- 软件更新自动重启，保留本地评分、批注与设置

### 管理后台

- 管理员：封禁 / 解封用户、隐藏 / 恢复评论、查看反馈、修改反馈状态与备注
- 超级管理员：新建 / 编辑 / 删除账号、调整角色、重置密码

> 密码使用 scrypt 单向哈希保存，无法查看明文；忘记密码时由超级管理员重置。

---

## 下载

从 [GitHub Releases](https://github.com/Yuanloss/TavernCas/releases) 下载：

| 包 | 大小 | 说明 |
|---|---|---|
| `TavernCas-<版本>-desktop.zip` | ~266 MB | **推荐**。Electron 桌面版，解压后运行 `TavernCas.exe` |
| `TavernCas-<版本>-standalone.exe` | ~210 MB | 单文件版，首次运行释放数据，用浏览器打开 |
| `TavernCas-<版本>-full.zip` | ~143 MB | 目录版，含卡图，浏览器运行 |
| `TavernCas-<版本>-lite.zip` | ~37 MB | 不含卡图，首次运行下载数据 |
| `TavernCas-<版本>-exe.zip` | ~143 MB | 单文件浏览器版，复用系统 Edge |

- 首次启动会在 `127.0.0.1:5178` 启动本地服务，只监听本机
- 端口被占用时自动切换端口
- 软件未做代码签名，Windows SmartScreen 提示时选择「更多信息 → 仍要运行」

---

## 从源码运行

需要 Node.js ≥ 20。

```bash
git clone https://github.com/Yuanloss/TavernCas.git
cd TavernCas

npm install
cd web-next
npm install
npm run build
cd ..

npm run fetch          # 首次抓取数据与卡图
npm start              # 浏览器方式运行
npm run start:desktop  # Electron 桌面方式运行
```

### 打包

```bash
npm run package:desktop    # Electron 便携版
npm run package:standalone # 单文件版
npm run package:exe        # 单文件浏览器版
npm run package:full       # 含卡图完整包
npm run package:lite       # 不含卡图 lite 包
```

---

## 更新与发布

- 顶栏「更新」：检查软件/数据版本，支持同步数据、更新软件、全部更新。
- 软件更新优先下载 **app-core**（约 2 MB，仅 `resources/app` 代码，不含 Electron 运行时和 data）；服务器没有 core 包时才回退到完整包。
- 数据按 `manifest.json` 的 sha256 增量同步，更新前备份到 `data/.backup-update-*`。
- 发布新版本：

```bash
node tools/publish-release.mjs
```

生成 `dist/release/`，上传到服务器：

```
/opt/taverncas/releases/release.json
/opt/taverncas/releases/TavernCas-<版本>-core.zip
/opt/taverncas/releases/TavernCas-<版本>-desktop.zip
/opt/taverncas/releases/TavernCas-<版本>-standalone.exe
/opt/taverncas/data-files/manifest.json
/opt/taverncas/data-files/data/...
```

---

## 目录结构

```
main.mjs / preload.cjs     Electron 主进程 / 预加载脚本
server/                    云端 API（Fastify + SQLite）
web-next/                  Vue 3 + TypeScript + Vite + Pinia 前端源码
web/next/                  前端构建产物
web/                       OBS 投屏页等静态页面
tools/                     数据抓取、构建、打包、发布脚本
  serve.mjs                本地服务与 REST 接口
  fetch.mjs                官方卡池抓取
  publish-release.mjs      生成 app-core / 更新清单
data/snapshots/            版本快照
data/meta/                 字典、机制、改动、移除名单等
data/images/               卡图（webp，<dbfId>-n.webp / -g.webp）
```

---

## 数据来源

| 内容 | 来源 |
|---|---|
| 卡牌数据与卡图 | 暴雪国服卡池接口 `webapi.blizzard.cn` |
| 补丁说明 | 官方公告 `hs.blizzard.cn` |
| 37.2 预览、移除名单、时空扭曲 | 社区预览数据 `bg-db.pages.dev`（旅法师营地「跳刀亚瑟」）+ 官方公告 |
| 英雄技能 / 护甲 / 伙伴 | HearthstoneJSON / HearthSim |
| 被移除卡、时空扭曲、伙伴卡图 | `hearthstone.wiki.gg`、`hsbg.cards` |
| 等级盾牌 / 单双打图标 | `battlegrounds.gamerhub.cn` |

---

## 快捷键

| 键 | 作用 |
|---|---|
| `/` | 聚焦搜索 |
| `B` | 查看大图 |
| `G` | 切换金色卡图 |
| `C` | 进入选卡对比 |
| `←` `→` | 上一张 / 下一张 |
| `Esc` | 关闭浮层 / 退出选卡 / 关闭详情 |
| `Ctrl+C` | 复制选中文字 |

---

## 致谢

- 暴雪娱乐《炉石传说》团队：卡牌数据、卡图与官方公告
- 旅法师营地「跳刀亚瑟」：bg-db 预览数据与移除名单
- HearthstoneJSON / HearthSim 社区：英雄技能、护甲、伙伴与历史版本数据
- Hearthstone Wiki 社区：被移除卡、时空扭曲与伙伴中文卡图
- `battlegrounds.gamerhub.cn`：等级盾牌与单双打图标参考
- Dan Scott：鲍勃（Bob the Bartender）立绘，本工具图标取自该作
- Vue / Vite / Electron / JSZip / docx 等开源项目
- 所有参与评分、留言、反馈和测试的玩家

---

## 免责声明

- 本项目是个人制作的资料工具，与暴雪娱乐无关，不使用官方标识作为品牌
- 「预览」数据来自公告与社区整理，不代表当前对局已开放
- 卡牌名称、卡图与公告内容版权归暴雪娱乐所有，仅用于学习与内容创作
- 应用图标使用鲍勃立绘（作者 Dan Scott），仅供个人使用

---

## License

代码以 [MIT License](LICENSE) 开源。  
卡牌数据、卡图与公告内容版权归暴雪娱乐所有，不随 MIT 协议授权。

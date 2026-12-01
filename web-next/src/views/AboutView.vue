<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useCardsStore } from '../stores/cards';

interface AboutInfo {
  version?: string;
  author?: string;
  node?: string;
  electron?: string | null;
  chrome?: string | null;
  platform?: string;
  dataVersion?: number;
  stats?: {
    cards?: number;
    images?: number;
    timewarp?: number;
    buddy?: number;
    snapshots?: number;
    patch?: string;
    season?: string;
    fetchedAt?: string;
  };
}

const cards = useCardsStore();
const info = ref<AboutInfo | null>(null);

onMounted(async () => {
  try {
    info.value = (await fetch('/api/about').then((r) => r.json())) as AboutInfo;
  } catch {
    info.value = null;
  }
});

const version = computed(() => info.value?.version || '0.7.7');
const author = computed(() => info.value?.author || 'Yuanloss');
const stats = computed(() => {
  const s = info.value?.stats || {};
  const latest = [...cards.snapshots].sort((a, b) => b.dataVersion - a.dataVersion)[0];
  return [
    { value: s.cards ?? latest?.cardCount ?? '—', label: '卡牌' },
    { value: s.images ?? '—', label: '卡图' },
    { value: s.timewarp ?? '—', label: '时空扭曲' },
    { value: s.buddy ?? '—', label: '伙伴' },
    { value: s.snapshots ?? cards.snapshots.length, label: '数据快照' },
    { value: s.patch || latest?.patch || '—', label: '补丁' },
  ];
});
const runtime = computed(() => {
  const i = info.value;
  if (!i) return '';
  const bits = ['Node ' + (i.node || '?')];
  if (i.electron) bits.push('Electron ' + i.electron);
  if (i.chrome) bits.push('Chromium ' + String(i.chrome).split('.')[0]);
  if (i.platform) bits.push(i.platform);
  return bits.join(' · ');
});
const fetched = computed(() => {
  const v = info.value?.stats?.fetchedAt;
  if (!v) return '';
  return new Date(v).toLocaleString('zh-CN');
});
</script>

<template>
  <section class="about">
    <header class="hero">
      <img class="logo" src="/icon.png" alt="TavernCas" />
      <div class="hero-text">
        <h1>TavernCas <span class="ver">v{{ version }}</span></h1>
        <p class="tagline">炉石传说酒馆战棋 · 卡牌资料 / 版本对比 / 补丁说明</p>
        <div class="hero-links">
          <a :href="`https://github.com/${author}`" target="_blank" rel="noreferrer">作者 {{ author }}（GitHub）</a>
          <span class="dot">·</span>
          <a href="https://github.com/Yuanloss/TavernCas" target="_blank" rel="noreferrer">GitHub 仓库</a>
          <span class="dot">·</span>
          <a href="https://space.bilibili.com/296879856" target="_blank" rel="noreferrer">哔哩哔哩主页</a>
        </div>
      </div>
    </header>

    <div class="stats">
      <div v-for="s in stats" :key="s.label" class="stat">
        <b>{{ s.value }}</b>
        <span>{{ s.label }}</span>
      </div>
    </div>

    <div class="cols">
      <section class="card-surface block">
        <h3>维护</h3>
        <p>
          <b>作者：</b>
          <a :href="`https://github.com/${author}`" target="_blank" rel="noreferrer">{{ author }}</a>
          <span class="muted">（个人作品，非官方工具）</span>
        </p>
        <p>
          <b>数据：</b>v{{ info?.dataVersion ?? '—' }}
          <span v-if="info?.stats?.patch"> · {{ info.stats.patch }}</span>
          <span v-if="info?.stats?.season"> · {{ info.stats.season }}</span>
        </p>
        <p v-if="fetched" class="muted small">最近快照：{{ fetched }}</p>
        <p v-if="runtime" class="muted small">运行：{{ runtime }}</p>
        <p>
          <b>项目：</b>
          <a href="https://github.com/Yuanloss/TavernCas" target="_blank" rel="noreferrer">GitHub 仓库</a>
          <span class="dot">·</span>
          <a href="https://space.bilibili.com/296879856" target="_blank" rel="noreferrer">哔哩哔哩主页</a>
        </p>
        <p class="muted small">
          遇到问题或有建议，可通过「反馈」提交，也可以在 GitHub 提 Issue。
        </p>
      </section>

      <section class="card-surface block">
        <h3>数据来源</h3>
        <ul class="links">
          <li>卡牌与卡图：暴雪国服卡池接口 <code>webapi.blizzard.cn</code></li>
          <li>补丁说明：官方公告 <code>hs.blizzard.cn</code></li>
          <li>
            37.2 预览与移除名单：<a href="https://bg-db.pages.dev" target="_blank" rel="noreferrer">bg-db.pages.dev</a>
            <span class="muted">（旅法师营地「跳刀亚瑟」）</span>
          </li>
          <li>英雄技能 / 护甲 / 伙伴：<a href="https://api.hearthstonejson.com" target="_blank" rel="noreferrer">HearthstoneJSON</a></li>
          <li>被移除卡、时空扭曲与伙伴卡图：<a href="https://hearthstone.wiki.gg" target="_blank" rel="noreferrer">hearthstone.wiki.gg</a></li>
          <li>37.2 卡图索引与客户端补全：<code>hsbg.cards</code> + 本地客户端</li>
          <li>等级盾牌 / 单双打图标：<code>battlegrounds.gamerhub.cn</code></li>
        </ul>
      </section>
    </div>

    <section class="card-surface block">
      <h3>致谢</h3>
      <ul class="links thanks">
        <li>暴雪娱乐《炉石传说》团队：卡牌数据、卡图与官方公告</li>
        <li>旅法师营地「跳刀亚瑟」：bg-db 的预览数据与移除名单</li>
        <li>HearthstoneJSON / HearthSim 社区：英雄技能、护甲、伙伴与历史版本数据</li>
        <li>Hearthstone Wiki 社区：被移除卡、时空扭曲与伙伴的中文卡图</li>
        <li>Dan Scott：鲍勃（Bob the Bartender）立绘，本工具图标取自该作</li>
        <li>Vue / Vite / Electron / JSZip / docx 等开源项目，以及所有参与评分、留言和反馈的玩家</li>
      </ul>
    </section>

    <div class="cols">
      <section class="card-surface block">
        <h3>功能</h3>
        <ul class="links">
          <li>英雄 · 随从 · 酒馆法术 · 时空扭曲 · 饰品 · 伙伴 · 奖励 · 畸变分类浏览</li>
          <li>等级 / 种族 / 关键词 / 改动状态筛选，当前卡池与版本清单对比</li>
          <li>卡牌详情、金色切换、改动前后对照、评分与批注</li>
          <li>对比组、版本清单、Word / TXT / PNG / 图片 ZIP 导出</li>
          <li>OBS 投屏、交流广场、云端评分与留言</li>
          <li>软件与卡牌数据增量更新</li>
        </ul>
      </section>

      <section class="card-surface block">
        <h3>快捷键</h3>
        <ul class="kbd">
          <li><kbd>/</kbd> 搜索</li>
          <li><kbd>←</kbd><kbd>→</kbd> 上一张 / 下一张</li>
          <li><kbd>G</kbd> 金色卡图</li>
          <li><kbd>B</kbd> 查看大图</li>
          <li><kbd>C</kbd> 对比选卡</li>
          <li><kbd>Esc</kbd> 关闭详情 / 弹层</li>
          <li><kbd>Ctrl</kbd> + <kbd>C</kbd> 复制选中文字</li>
        </ul>
        <p class="muted small">右侧顶部「更新」可检查软件与数据版本。</p>
      </section>
    </div>

    <section class="card-surface block snapshots">
      <h3>数据快照</h3>
      <ul>
        <li v-for="s in cards.snapshots" :key="s.dataVersion">
          <b>{{ s.patch }}</b> · {{ s.season }} · {{ s.cardCount }} 张
          <span class="muted">（{{ s.seasonState === 'preview' ? '预览' : '归档' }}）</span>
        </li>
      </ul>
    </section>

    <p class="legal">
      本项目采用 MIT License 开源，代码托管于
      <a href="https://github.com/Yuanloss/TavernCas" target="_blank" rel="noreferrer">GitHub</a>。
      非官方个人作品，与暴雪娱乐无关。卡牌名称、卡图与公告内容版权归暴雪娱乐所有，仅用于学习与内容创作。
    </p>

    <RouterLink class="btn ghost back" to="/">返回资料库</RouterLink>
  </section>
</template>

<style scoped>
.about {
  padding: 28px 24px 60px;
  max-width: 980px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.hero {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 6px 2px 4px;
}
.logo {
  width: 76px;
  height: 76px;
  border-radius: 18px;
  border: 1px solid var(--line-2);
  box-shadow: var(--shadow);
}
.hero-text {
  min-width: 0;
}
h1 {
  font-family: var(--serif);
  font-size: 28px;
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.ver {
  font-family: var(--sans);
  font-size: 12px;
  font-weight: 500;
  color: var(--gold-2);
  border: 1px solid var(--gold);
  background: var(--gold-dim);
  border-radius: 999px;
  padding: 2px 8px;
}
.tagline {
  margin: 5px 0 6px;
  color: var(--muted);
  font-size: 13px;
}
.hero-links {
  font-size: 12px;
  color: var(--muted);
}
.hero-links a,
.links a {
  color: var(--gold-2);
  text-decoration: none;
}
.hero-links a:hover,
.links a:hover {
  text-decoration: underline;
}
.dot {
  margin: 0 6px;
  color: var(--muted-2);
}
.stats {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}
.stat {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.stat b {
  font-family: var(--serif);
  font-size: 18px;
  color: var(--gold-2);
}
.stat span {
  font-size: 11px;
  color: var(--muted);
}
.cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  align-items: start;
}
.block {
  padding: 16px 18px;
}
h3 {
  margin: 0 0 9px;
  font-family: var(--serif);
  font-size: 16px;
}
ul {
  margin: 0;
  padding-left: 18px;
  line-height: 1.9;
  font-size: 13px;
}
.links li {
  margin-bottom: 3px;
}
.thanks li {
  line-height: 1.8;
}
.muted {
  color: var(--muted);
}
.small {
  font-size: 11px;
  line-height: 1.7;
  margin: 5px 0 0;
}
p {
  margin: 5px 0;
  font-size: 13px;
  line-height: 1.7;
}
code {
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 11px;
}
.kbd {
  list-style: none;
  padding-left: 0;
}
.kbd li {
  display: flex;
  align-items: center;
  gap: 4px;
}
kbd {
  border: 1px solid var(--line-2);
  border-radius: 4px;
  padding: 1px 6px;
  font-size: 11px;
  background: var(--panel);
}
.snapshots ul {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  padding-left: 0;
  list-style: none;
}
.legal {
  margin: 2px 2px 0;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.7;
}
.legal a {
  color: var(--gold-2);
  text-decoration: none;
}
.legal a:hover {
  text-decoration: underline;
}
.back {
  align-self: flex-start;
}
@media (max-width: 820px) {
  .stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .cols {
    grid-template-columns: 1fr;
  }
}
</style>


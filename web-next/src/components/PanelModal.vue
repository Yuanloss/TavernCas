<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';
import { useProjectionStore } from '../stores/projection';
import { useCompareStore } from '../stores/compare';

const ui = useUiStore();
const proj = useProjectionStore();
const cmp = useCompareStore();
const router = useRouter();
const copied = ref(false);

const filterCount = computed(() => ui.navList.length);
const panelUrl = proj.panelUrl();

async function runFilter(del: 'open' | 'push') {
  try {
    const result = await proj.projectFilter(del);
    ui.showToast(result === 'off' ? '已关闭投屏' : del === 'open' ? '已投屏当前筛选' : '已仅推送当前筛选');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '投屏失败', 'err');
  }
}

async function startBuild(del: 'open' | 'push') {
  // 已处于同一投屏状态时，再点一次 = 关闭投屏，而不是再次进入选卡
  if (proj.isActive('set', del)) {
    try {
      await proj.clearPanel();
      ui.showToast('已关闭投屏');
    } catch (e) {
      ui.showToast(e instanceof Error ? e.message : '关闭投屏失败', 'err');
    }
    return;
  }
  proj.beginBuild(del);
  cmp.cancel();
  ui.closeDetail();
  ui.panelOpen = false;
  ui.showToast('进入资料库选卡，完成后回到投屏');
  router.push('/');
}

async function stopProjection() {
  try {
    await proj.clearPanel();
    ui.showToast('已关闭投屏');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '关闭投屏失败', 'err');
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(panelUrl);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
    ui.showToast('已复制投屏地址');
  } catch {
    ui.showToast('复制失败，请手动复制', 'err');
  }
}
</script>

<template>
  <div class="overlay" @click.self="ui.panelOpen = false">
    <div class="modal">
      <header class="head">
        <div>
          <h3>OBS 投屏</h3>
          <p class="muted small">透明底卡面，可直接叠在直播画面上</p>
        </div>
        <button class="close" type="button" aria-label="关闭" @click="ui.panelOpen = false">✕</button>
      </header>

      <section class="block">
        <div class="block-title">
          <b>投屏筛选页面已筛选卡牌</b>
          <span class="muted">{{ filterCount }} 张</span>
        </div>
        <p class="muted small">使用资料库当前筛选结果，按当前排序投屏。</p>
        <div class="row">
          <button
            class="btn"
            :class="{ active: proj.isActive('filter', 'open') }"
            type="button"
            :disabled="!filterCount"
            @click="runFilter('open')"
          >
            {{ proj.isActive('filter', 'open') ? '投屏中' : '投屏筛选页面已筛选卡牌' }}
          </button>
          <button
            class="btn ghost"
            :class="{ active: proj.isActive('filter', 'push') }"
            type="button"
            :disabled="!filterCount"
            @click="runFilter('push')"
          >
            {{ proj.isActive('filter', 'push') ? '仅推送中' : '仅推送' }}
          </button>
        </div>
        <p class="muted small">同一组「投屏 / 仅推送」互斥；再点一次可关闭投屏。</p>
      </section>

      <section class="block">
        <div class="block-title">
          <b>建立新的投屏卡牌集</b>
          <span v-if="proj.setIds.length" class="muted">上次 {{ proj.setIds.length }} 张</span>
        </div>
        <p class="muted small">进入资料库选卡，可增删、调整顺序，完成后回到本页。</p>
        <div class="row">
          <button
            class="btn"
            :class="{ active: proj.isActive('set', 'open') }"
            type="button"
            @click="startBuild('open')"
          >
            {{ proj.isActive('set', 'open') ? '投屏中' : '建立新的投屏卡牌集' }}
          </button>
          <button
            class="btn ghost"
            :class="{ active: proj.isActive('set', 'push') }"
            type="button"
            @click="startBuild('push')"
          >
            {{ proj.isActive('set', 'push') ? '仅推送中' : '仅推送' }}
          </button>
        </div>
        <p class="muted small">与上面的筛选投屏互斥；建立新卡牌集会替换当前投屏。</p>
      </section>

      <section class="block">
        <div class="status">
          <span class="muted">当前投屏：</span><b>{{ proj.statusText }}</b>
          <button
            v-if="proj.source"
            class="btn mini ghost stop-btn"
            type="button"
            :disabled="proj.pushing"
            @click="stopProjection"
          >
            关闭投屏
          </button>
        </div>
      </section>

      <section class="block">
        <b>OBS 浏览器源地址</b>
        <div class="url-row">
          <code>{{ panelUrl }}</code>
          <button class="btn mini" type="button" @click="copy">{{ copied ? '已复制' : '复制' }}</button>
        </div>
        <p class="muted small">
          在 OBS 里添加「浏览器」源，粘贴上面的地址；页面是透明底，不用抠像。
        </p>
      </section>

      <section class="block">
        <b>OBS 用法</b>
        <ol class="tips">
          <li>点击上面的「投屏筛选页面已筛选卡牌」或「建立新的投屏卡牌集」，先把卡推送到投屏页。</li>
          <li>在 OBS 添加「浏览器」源，填入上面的地址，宽高按卡面比例设置。</li>
          <li>录制时在 OBS 里右键该源 →「交互」，可直接按 <kbd>←</kbd> <kbd>→</kbd> 切卡、<kbd>G</kbd> 切金色、<kbd>H</kbd> 隐藏提示。</li>
          <li>回到主界面改筛选或重新建卡牌集后，再点一次投屏按钮即可整批替换。</li>
        </ol>
      </section>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(20, 12, 4, 0.62);
  backdrop-filter: blur(4px);
}
.modal {
  width: min(620px, 100%);
  max-height: 88vh;
  overflow: auto;
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}
h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 18px;
}
.small {
  font-size: 11px;
  margin: 3px 0 0;
  line-height: 1.6;
}
.close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--text);
}
.block {
  padding: 12px 18px;
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.block b {
  font-size: 13px;
}
.block-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.btn.active {
  border-color: var(--gold);
  color: #2a1c07;
  background: linear-gradient(180deg, #e8b45a, #c8933a);
  box-shadow: 0 0 0 2px var(--gold-dim);
}
.btn.ghost.active {
  color: var(--gold-2);
  background: var(--gold-dim);
}
.status {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
}
.status b {
  color: var(--gold-2);
}
.stop-btn {
  margin-left: auto;
  font-size: 11px;
}
.url-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.url-row code {
  flex: 1;
  min-width: 0;
  overflow: auto;
  white-space: nowrap;
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 5px 8px;
  font-size: 12px;
  color: var(--gold-2);
}
.tips {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.9;
  color: var(--muted);
}
kbd {
  border: 1px solid var(--line-2);
  background: var(--panel-2);
  border-radius: 4px;
  padding: 0 5px;
  font-size: 11px;
  color: var(--text);
}
</style>

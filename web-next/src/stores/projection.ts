import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { selectedId, useUiStore } from './ui';

export type ProjectionSource = 'filter' | 'set' | 'single';
export type ProjectionDelivery = 'open' | 'push';

const PANEL_URL = () => `${location.origin}/panel`;

export const useProjectionStore = defineStore('projection', () => {
  const ui = useUiStore();

  const source = ref<ProjectionSource | null>(null);
  const delivery = ref<ProjectionDelivery | null>(null);
  const singleId = ref<number | null>(null);
  const setIds = ref<number[]>([]);
  const building = ref<false | ProjectionDelivery>(false);
  const buildingIds = ref<number[]>([]);
  const pushing = ref(false);

  const isActive = (src: ProjectionSource, del?: ProjectionDelivery) =>
    source.value === src && (!del || delivery.value === del);
  const isSingleActive = (id: number, del?: ProjectionDelivery) =>
    source.value === 'single' && singleId.value === id && (!del || delivery.value === del);
  const hasBuild = (id: number) => buildingIds.value.includes(id);
  const statusText = computed(() => {
    if (!source.value) return '未投屏';
    const label = source.value === 'filter' ? '筛选结果' : source.value === 'set' ? '投屏卡牌集' : '单张卡';
    return `${label} · ${delivery.value === 'open' ? '已打开投屏' : '仅推送'}`;
  });

  function openPanelWindow() {
    const win = window.open(PANEL_URL(), 'taverncas-panel', 'width=960,height=760');
    return !!win;
  }

  async function pushIds(ids: number[]) {
    const res = await fetch('/api/panel/ids', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, index: 0 }),
    });
    if (!res.ok) throw new Error(`投屏服务返回 ${res.status}`);
  }

  async function clearPanel() {
    await pushIds([]).catch(() => undefined);
    source.value = null;
    delivery.value = null;
    singleId.value = null;
  }

  async function project(
    ids: number[],
    src: ProjectionSource,
    del: ProjectionDelivery,
    sid: number | null = null,
    toggle = true
  ): Promise<'on' | 'off'> {
    // 同一按钮再点一次 = 关闭投屏
    if (toggle && isActive(src, del) && (src !== 'single' || singleId.value === sid)) {
      await clearPanel();
      return 'off';
    }
    if (!ids.length) throw new Error('没有可投屏的卡牌');
    pushing.value = true;
    try {
      await pushIds(ids);
      source.value = src;
      delivery.value = del;
      singleId.value = sid;
      if (del === 'open') openPanelWindow();
      return 'on';
    } finally {
      pushing.value = false;
    }
  }

  async function projectFilter(del: ProjectionDelivery) {
    return project(ui.navList.map(selectedId), 'filter', del);
  }

  async function projectSingle(id: number, del: ProjectionDelivery) {
    return project([id], 'single', del, id);
  }

  function beginBuild(del: ProjectionDelivery) {
    building.value = del;
    buildingIds.value = [];
  }

  function toggleBuild(id: number) {
    const set = new Set(buildingIds.value);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    buildingIds.value = [...set];
  }

  function moveBuild(index: number, delta: -1 | 1) {
    const arr = [...buildingIds.value];
    const to = index + delta;
    if (to < 0 || to >= arr.length) return;
    [arr[index], arr[to]] = [arr[to], arr[index]];
    buildingIds.value = arr;
  }

  function removeBuild(index: number) {
    buildingIds.value = buildingIds.value.filter((_, i) => i !== index);
  }

  function cancelBuild() {
    building.value = false;
    buildingIds.value = [];
  }

  async function finishBuild() {
    if (!building.value) return null;
    const del = building.value;
    const ids = [...buildingIds.value];
    if (!ids.length) throw new Error('先选几张卡再加入投屏');
    setIds.value = ids;
    building.value = false;
    buildingIds.value = [];
    await project(ids, 'set', del, null, false);
    return del;
  }

  return {
    source,
    delivery,
    singleId,
    setIds,
    building,
    buildingIds,
    pushing,
    statusText,
    isActive,
    isSingleActive,
    hasBuild,
    projectFilter,
    projectSingle,
    beginBuild,
    toggleBuild,
    moveBuild,
    removeBuild,
    cancelBuild,
    finishBuild,
    clearPanel,
    openPanelWindow,
    panelUrl: PANEL_URL,
  };
});

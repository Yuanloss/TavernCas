import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Card, PoolCard } from '../types';

export interface CompareItem {
  kind: 'card' | 'pool';
  id: number;
  card: Card | PoolCard;
}

export const useCompareStore = defineStore('compare', () => {
  const items = ref<CompareItem[]>([]);
  const open = ref(false);
  const picking = ref(false);
  const MAX = 7;

  const ids = computed(() => items.value.map((i) => i.id));

  function has(id: number) {
    return items.value.some((i) => i.id === id);
  }

  function add(kind: 'card' | 'pool', card: Card | PoolCard): boolean {
    const id = kind === 'card' ? (card as Card).id : (card as PoolCard).dbfId;
    if (has(id) || items.value.length >= MAX) return false;
    items.value.push({ kind, id, card });
    return true;
  }

  function remove(id: number) {
    items.value = items.value.filter((i) => i.id !== id);
    if (!items.value.length) {
      open.value = false;
      picking.value = false;
    }
  }

  function clear() {
    items.value = [];
    open.value = false;
    picking.value = false;
  }

  function show() {
    if (items.value.length) open.value = true;
  }

  function reorder(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= items.value.length || to >= items.value.length) return;
    const [item] = items.value.splice(from, 1);
    items.value.splice(to, 0, item);
  }

  /** 从详情「添加对比」进入选卡模式 */
  function start(kind: 'card' | 'pool', card: Card | PoolCard): boolean {
    const id = kind === 'card' ? (card as Card).id : (card as PoolCard).dbfId;
    if (!has(id) && items.value.length >= MAX) {
      open.value = true;
      return false;
    }
    add(kind, card);
    picking.value = true;
    open.value = false;
    return true;
  }

  /** 选卡模式下点击卡面：已选则移除，未选则加入 */
  function toggle(kind: 'card' | 'pool', card: Card | PoolCard): boolean {
    const id = kind === 'card' ? (card as Card).id : (card as PoolCard).dbfId;
    if (has(id)) {
      remove(id);
      return true;
    }
    return add(kind, card);
  }

  function finish() {
    picking.value = false;
    if (items.value.length) open.value = true;
  }

  function cancel() {
    picking.value = false;
  }

  /** 对比弹层里「继续添加」：关闭弹层，回到选卡模式 */
  function resumePicking() {
    if (!items.value.length) return;
    open.value = false;
    picking.value = true;
  }

  return {
    items,
    open,
    picking,
    MAX,
    ids,
    has,
    add,
    remove,
    clear,
    show,
    reorder,
    start,
    toggle,
    finish,
    cancel,
    resumePicking,
  };
});

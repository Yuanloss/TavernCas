<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{
  id: number;
  name: string;
  img: string;
  gold: boolean;
  tier: number;
  attack: number | null;
  health: number;
  type: string;
  races?: string;
  owner?: string;
  archivedHero?: boolean;
  changed?: boolean;
  tags?: string[];
  note?: string;
  compared?: boolean;
  removed?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  picking?: boolean;
}>();

defineEmits<{ (e: 'open'): void }>();

const failed = ref(false);
const failedAll = ref(false);
const src = computed(() => {
  if (failed.value && !props.gold) return `/data/images/${props.id}-g.webp`;
  return props.img;
});
function onError() {
  if (!failed.value && !props.gold && props.img) {
    failed.value = true;
    return;
  }
  failedAll.value = true;
}

const TAG_LABEL: Record<string, string> = { new: '新', returning: '回', diff: '改' };
const tagList = computed(() => {
  const list = props.tags?.length ? props.tags : props.changed ? ['diff'] : [];
  return list.filter((t) => TAG_LABEL[t]);
});
const leftTag = computed(() => tagList.value[0] || '');
const rightTag = computed(() => (tagList.value.length > 1 ? tagList.value[1] : ''));
</script>

<template>
  <button
    class="tile"
    :class="{ compared, removed, picking, archived: archivedHero }"
    type="button"
    @click="$emit('open')"
  >
    <div class="art">
      <img v-if="img && !failedAll" :src="src" :alt="name" @error="onError" />
      <div v-else class="placeholder">
        <span class="ph-type">{{ type }}</span>
        <span class="ph-name">{{ name }}</span>
      </div>
      <span v-if="leftTag" class="tag tag-left" :class="'tag-' + leftTag">{{ TAG_LABEL[leftTag] }}</span>
      <span v-if="rightTag" class="tag tag-right" :class="'tag-' + rightTag">{{ TAG_LABEL[rightTag] }}</span>
      <span v-if="disabled" class="tag tag-disabled" :title="disabledReason || '禁用'">禁</span>
      <span v-if="note" class="note">{{ note }}</span>
      <span v-if="picking" class="pick-mark" :class="{ on: compared }">{{ compared ? '✓' : '+' }}</span>
    </div>
    <div class="caption">
      <span class="name">{{ name }}</span>
      <span class="meta">
        <template v-if="type === '随从' && attack !== null"> {{ attack }}/{{ health }}</template>
        <template v-if="races"> · {{ races }}</template>
      </span>
      <span v-if="owner" class="owner">英雄 · {{ owner }}</span>
    </div>
  </button>
</template>

<style scoped>
.tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: none;
  border: 0;
  padding: 0;
  text-align: left;
  color: inherit;
}
.art {
  position: relative;
  aspect-ratio: 404 / 558;
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--art-bg);
  border: 1px solid var(--line);
  transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}
.art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  transition: transform 0.25s ease;
}
.placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px;
  background: var(--panel-2);
}
.ph-type {
  font-size: 10px;
  color: var(--muted);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 1px 8px;
}
.ph-name {
  font-size: 12px;
  color: var(--text);
  text-align: center;
  line-height: 1.35;
}
.tile:hover .art {
  transform: translateY(-3px);
  border-color: var(--gold);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(232, 180, 90, 0.25);
}
.tile:hover .art img {
  transform: scale(1.04);
}
.tile.archived .art img {
  object-fit: cover;
  object-position: 50% 14%;
  transform: scale(2.2);
  transform-origin: 50% 0;
}
.tile.archived:hover .art img {
  transform: scale(2.25);
}
.tier-icon {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 28px;
  height: 28px;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.45));
  pointer-events: none;
}
.tier-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.tag {
  position: absolute;
  top: 6px;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
.tag-disabled {
  top: 6px;
  right: 6px;
  left: auto;
  background: rgba(120, 28, 32, 0.92);
  color: #ffd7d7;
  border: 1px solid rgba(255, 145, 145, 0.7);
  font-size: 12px;
  z-index: 3;
}
.tag-left {
  left: 6px;
}
.tag-right {
  right: 6px;
}
.tag-new {
  background: #3f7a2f;
}
.tag-returning {
  background: #2f5f9e;
}
.tag-diff {
  background: var(--red);
}
.gold-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  background: var(--gold);
  color: #2a1c07;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
}
.note {
  position: absolute;
  left: 6px;
  bottom: 6px;
  max-width: calc(100% - 12px);
  background: rgba(8, 10, 14, 0.85);
  border: 1px solid rgba(232, 180, 90, 0.45);
  color: var(--gold-2);
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tile.compared .art {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px rgba(106, 169, 255, 0.55);
}
.tile.removed .art {
  filter: grayscale(0.7) brightness(0.75);
}
.tile.removed .name {
  color: var(--muted);
  text-decoration: line-through;
}
.pick-mark {
  position: absolute;
  right: 6px;
  bottom: 6px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 13px;
  background: rgba(8, 10, 14, 0.8);
  border: 1px solid var(--line-2);
  color: var(--muted);
}
.pick-mark.on {
  background: var(--blue);
  border-color: var(--blue);
  color: #fff;
}
.caption {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 0 2px;
}
.name {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.meta {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.owner {
  font-size: 10px;
  color: var(--gold-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>







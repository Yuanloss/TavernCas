<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { deleteComment, getComments, likeComment, postComment } from '../api/cloud';
import { formatTime } from '../utils/time';
import type { Comment } from '../types';

const props = defineProps<{ cardId: number; version: string }>();
const auth = useAuthStore();
const ui = useUiStore();

const items = ref<Comment[]>([]);
const nextCursor = ref<number | null>(null);
const loading = ref(false);
const posting = ref(false);
const content = ref('');
const replyTo = ref<Comment | null>(null);
const emojiOpen = ref(false);

const EMOJIS = ['😀', '😂', '🤔', '👍', '🔥', '❤️', '🎉', '😭', '😡', '🤯', '🐛', '🃏', '🏆', '💡', '👀', '🙏'];

const topLevel = computed(() => items.value.filter((c) => !c.parentId));
function repliesOf(id: number) {
  return items.value.filter((c) => c.parentId === id);
}
const total = computed(() => items.value.length);

async function load(reset = true) {
  loading.value = true;
  try {
    const res = await getComments(props.cardId, props.version, reset ? null : nextCursor.value);
    items.value = reset ? res.items : [...items.value, ...res.items];
    nextCursor.value = res.nextCursor;
  } catch {
    /* 留言加载失败不阻塞浏览 */
  } finally {
    loading.value = false;
  }
}

function startReply(c: Comment) {
  replyTo.value = c;
  emojiOpen.value = false;
}

function cancelReply() {
  replyTo.value = null;
}

function addEmoji(e: string) {
  content.value += e;
  emojiOpen.value = false;
}

async function submit() {
  if (!auth.isLoggedIn) {
    ui.loginOpen = true;
    return;
  }
  const text = content.value.trim();
  if (!text) return;
  posting.value = true;
  try {
    const token = await auth.ensureAccess();
    const parentId = replyTo.value ? replyTo.value.parentId || replyTo.value.id : null;
    const res = await postComment(props.cardId, text, props.version, token, parentId);
    items.value = [...items.value, res.comment];
    content.value = '';
    replyTo.value = null;
    ui.showToast(parentId ? '回复已发布' : '留言已发布');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '发布失败', 'err');
  } finally {
    posting.value = false;
  }
}

async function like(c: Comment) {
  if (!auth.isLoggedIn) {
    ui.loginOpen = true;
    return;
  }
  try {
    const token = await auth.ensureAccess();
    const res = await likeComment(c.id, token);
    c.liked = res.liked;
    c.likes = res.likes;
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '点赞失败', 'err');
  }
}

async function remove(c: Comment) {
  try {
    const token = await auth.ensureAccess();
    await deleteComment(c.id, token);
    items.value = items.value.filter((x) => x.id !== c.id && x.parentId !== c.id);
    ui.showToast('已删除');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '删除失败', 'err');
  }
}

function canDelete(c: Comment) {
  if (!auth.user) return false;
  return c.user.id === auth.user.id || auth.user.role === 'admin' || auth.user.role === 'super_admin';
}

onMounted(() => load(true));
watch(() => [props.cardId, props.version], () => load(true));
</script>

<template>
  <section class="comments">
    <div class="head">
      <h3>留言</h3>
      <span class="muted">{{ total }} 条 · 可回复 / 点赞 / 发 emoji</span>
    </div>

    <div class="editor">
      <div v-if="replyTo" class="reply-bar">
        回复 <b>@{{ replyTo.user.username }}</b>
        <button type="button" @click="cancelReply">取消</button>
      </div>
      <textarea
        v-model="content"
        class="input area"
        rows="3"
        maxlength="2000"
        :placeholder="auth.isLoggedIn ? '说点什么…（支持 emoji）' : '登录后可以留言'"
        @focus="!auth.isLoggedIn && (ui.loginOpen = true)"
      />
      <div class="editor-foot">
        <div class="tools">
          <button class="emoji-btn" type="button" title="插入表情" @click="emojiOpen = !emojiOpen">😀</button>
          <div v-if="emojiOpen" class="emoji-panel">
            <button v-for="e in EMOJIS" :key="e" type="button" @click="addEmoji(e)">{{ e }}</button>
          </div>
          <span class="muted">{{ content.length }}/2000</span>
        </div>
        <button class="btn primary" type="button" :disabled="posting || !content.trim()" @click="submit">
          {{ auth.isLoggedIn ? (replyTo ? '回复' : '发布') : '登录后发布' }}
        </button>
      </div>
    </div>

    <div v-if="loading && !items.length" class="muted small">加载留言…</div>
    <div v-else-if="!items.length" class="muted small">还没有留言，来抢沙发。</div>

    <ul class="list">
      <li v-for="c in topLevel" :key="c.id" class="item">
        <div class="item-head">
          <span class="user">{{ c.user.username }}</span>
          <span v-if="c.user.role !== 'user'" class="role">{{ c.user.role === 'super_admin' ? '超管' : '管理' }}</span>
          <span class="time">{{ formatTime(c.createdAt) }}</span>
          <button class="link" type="button" @click="like(c)" :class="{ liked: c.liked }">♥ {{ c.likes ?? 0 }}</button>
          <button class="link" type="button" @click="startReply(c)">回复</button>
          <button v-if="canDelete(c)" class="link danger" type="button" @click="remove(c)">删除</button>
        </div>
        <p class="content">{{ c.content }}</p>

        <ul v-if="repliesOf(c.id).length" class="replies">
          <li v-for="r in repliesOf(c.id)" :key="r.id" class="reply">
            <div class="item-head">
              <span class="user">{{ r.user.username }}</span>
              <span v-if="r.user.role !== 'user'" class="role">{{ r.user.role === 'super_admin' ? '超管' : '管理' }}</span>
              <span class="time">{{ formatTime(r.createdAt) }}</span>
              <button class="link" type="button" @click="like(r)" :class="{ liked: r.liked }">♥ {{ r.likes ?? 0 }}</button>
              <button class="link" type="button" @click="startReply(r)">回复</button>
              <button v-if="canDelete(r)" class="link danger" type="button" @click="remove(r)">删除</button>
            </div>
            <p class="content">{{ r.content }}</p>
          </li>
        </ul>
      </li>
    </ul>

    <button v-if="nextCursor" class="btn ghost more" type="button" :disabled="loading" @click="load(false)">
      加载更多
    </button>
  </section>
</template>

<style scoped>
.comments {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 16px;
}
.editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.reply-bar {
  font-size: 11px;
  color: var(--muted);
  background: var(--gold-dim);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 4px 8px;
}
.reply-bar b {
  color: var(--gold-2);
}
.reply-bar button {
  margin-left: 8px;
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 11px;
  text-decoration: underline;
}
.area {
  resize: vertical;
  min-height: 64px;
}
.editor-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tools {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
}
.emoji-btn {
  width: 28px;
  height: 26px;
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 6px;
}
.emoji-panel {
  position: absolute;
  left: 0;
  bottom: 32px;
  z-index: 5;
  width: 220px;
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 2px;
  padding: 6px;
  background: var(--panel);
  border: 1px solid var(--line-2);
  border-radius: 8px;
  box-shadow: var(--shadow);
}
.emoji-panel button {
  border: 0;
  background: none;
  font-size: 16px;
  padding: 2px;
}
.small {
  font-size: 12px;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.item {
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
.item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.user {
  color: var(--gold-2);
  font-weight: 600;
}
.role {
  font-size: 10px;
  border: 1px solid rgba(232, 180, 90, 0.4);
  color: var(--gold);
  border-radius: 999px;
  padding: 0 6px;
}
.time {
  color: var(--muted-2);
}
.link {
  background: none;
  border: 0;
  color: var(--muted);
  font-size: 12px;
  padding: 0;
}
.link:hover,
.link.liked {
  color: var(--red);
}
.link.danger {
  margin-left: auto;
}
.link.danger:hover {
  color: var(--red);
}
.content {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}
.replies {
  list-style: none;
  margin: 8px 0 0;
  padding: 0 0 0 14px;
  border-left: 2px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.reply .content {
  font-size: 12.5px;
}
.more {
  align-self: center;
}
</style>



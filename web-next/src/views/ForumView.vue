<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { formatTime } from '../utils/time';
import {
  createForumComment,
  createForumPost,
  getForumPost,
  getForumPosts,
  likeForumComment,
  likeForumPost,
} from '../api/cloud';
import type { ForumComment, ForumPost } from '../types';

const auth = useAuthStore();
const ui = useUiStore();

const CATS = [
  { key: '', label: '全部' },
  { key: 'guide', label: '攻略' },
  { key: 'deck', label: '阵容' },
  { key: 'question', label: '提问' },
  { key: 'chat', label: '闲聊' },
];
const CAT_LABEL: Record<string, string> = { guide: '攻略', deck: '阵容', question: '提问', chat: '闲聊' };
const EMOJIS = ['😀', '😂', '🤔', '👍', '🔥', '❤️', '🎉', '😭', '😡', '🤯', '🃏', '🏆', '💡', '👀', '🙏'];

const category = ref('');
const sort = ref<'hot' | 'new'>('new');
const q = ref('');
const posts = ref<ForumPost[]>([]);
const loading = ref(false);
const loadError = ref('');
const hasMore = ref(false);
const offset = ref(0);
const PAGE = 20;

const post = ref<ForumPost | null>(null);
const comments = ref<ForumComment[]>([]);
const postLoading = ref(false);
const commentText = ref('');
const replyTo = ref<ForumComment | null>(null);
const emojiOpen = ref(false);
const posting = ref(false);

const composerOpen = ref(false);
const form = ref({ title: '', category: 'chat', content: '' });
const creating = ref(false);

const topComments = computed(() => comments.value.filter((c) => !c.parentId));
function repliesOf(id: number) {
  return comments.value.filter((c) => c.parentId === id);
}

async function loadPosts(reset = true) {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await getForumPosts({
      category: category.value,
      sort: sort.value,
      q: q.value.trim(),
      limit: PAGE,
      offset: reset ? 0 : offset.value,
    });
    posts.value = reset ? res.items : [...posts.value, ...res.items];
    offset.value = (reset ? 0 : offset.value) + res.items.length;
    hasMore.value = res.items.length === PAGE;
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : '加载失败';
    ui.showToast(loadError.value, 'err');
  } finally {
    loading.value = false;
  }
}

function changeCategory(key: string) {
  category.value = key;
  loadPosts(true);
}

function changeSort(s: 'hot' | 'new') {
  sort.value = s;
  loadPosts(true);
}

async function openPost(p: ForumPost) {
  postLoading.value = true;
  post.value = p;
  comments.value = [];
  commentText.value = '';
  replyTo.value = null;
  try {
    const res = await getForumPost(p.id);
    post.value = res.post;
    comments.value = res.comments;
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '加载帖子失败', 'err');
  } finally {
    postLoading.value = false;
  }
}

function back() {
  post.value = null;
  comments.value = [];
  loadPosts(true);
}

async function togglePostLike() {
  if (!auth.isLoggedIn) return (ui.loginOpen = true);
  if (!post.value) return;
  try {
    const token = await auth.ensureAccess();
    const res = await likeForumPost(post.value.id, token);
    post.value.liked = res.liked;
    post.value.likes = res.likes;
    const inList = posts.value.find((p) => p.id === post.value!.id);
    if (inList) {
      inList.liked = res.liked;
      inList.likes = res.likes;
    }
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '点赞失败', 'err');
  }
}

async function toggleCommentLike(c: ForumComment) {
  if (!auth.isLoggedIn) return (ui.loginOpen = true);
  try {
    const token = await auth.ensureAccess();
    const res = await likeForumComment(c.id, token);
    c.liked = res.liked;
    c.likes = res.likes;
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '点赞失败', 'err');
  }
}

function startReply(c: ForumComment) {
  replyTo.value = c;
  emojiOpen.value = false;
}

function addEmoji(e: string) {
  commentText.value += e;
  emojiOpen.value = false;
}

async function submitComment() {
  if (!auth.isLoggedIn) return (ui.loginOpen = true);
  if (!post.value) return;
  const text = commentText.value.trim();
  if (!text) return;
  posting.value = true;
  try {
    const token = await auth.ensureAccess();
    const parentId = replyTo.value ? replyTo.value.parentId || replyTo.value.id : null;
    const res = await createForumComment(post.value.id, text, token, parentId);
    comments.value = [...comments.value, res.comment];
    post.value.comments += 1;
    commentText.value = '';
    replyTo.value = null;
    ui.showToast('评论已发布');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '发布失败', 'err');
  } finally {
    posting.value = false;
  }
}

function openComposer() {
  if (!auth.isLoggedIn) return (ui.loginOpen = true);
  form.value = { title: '', category: category.value || 'chat', content: '' };
  composerOpen.value = true;
}

async function submitPost() {
  if (!auth.isLoggedIn) return (ui.loginOpen = true);
  creating.value = true;
  try {
    const token = await auth.ensureAccess();
    const res = await createForumPost(token, form.value);
    composerOpen.value = false;
    ui.showToast('帖子已发布');
    await loadPosts(true);
    openPost(res.post);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '发布失败', 'err');
  } finally {
    creating.value = false;
  }
}

function excerpt(s: string) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > 120 ? t.slice(0, 120) + '…' : t;
}

onMounted(() => loadPosts(true));
</script>

<template>
  <section class="forum">
    <template v-if="!post">
      <header class="head">
        <div>
          <h1>交流广场</h1>
          <p class="muted">聊阵容、问打法、晒思路。发帖与评论需要登录。</p>
        </div>
        <button class="btn primary" type="button" @click="openComposer">＋ 发帖</button>
      </header>

      <div class="toolbar">
        <div class="cats">
          <button
            v-for="c in CATS"
            :key="c.key"
            type="button"
            class="cat"
            :class="{ on: category === c.key }"
            @click="changeCategory(c.key)"
          >
            {{ c.label }}
          </button>
        </div>
        <div class="tools">
          <input v-model="q" class="input search" placeholder="搜索帖子…" @keyup.enter="loadPosts(true)" />
          <button class="sort-btn" type="button" :class="{ on: sort === 'new' }" @click="changeSort('new')">最新</button>
          <button class="sort-btn" type="button" :class="{ on: sort === 'hot' }" @click="changeSort('hot')">热门</button>
        </div>
      </div>

      <div v-if="loadError" class="empty error">
        广场加载失败：{{ loadError }}<br /><span class="muted">服务端更新后即可使用。</span>
      </div>
      <div v-else-if="loading && !posts.length" class="empty">加载中…</div>
      <div v-else-if="!posts.length" class="empty">还没有帖子，来发第一帖吧。</div>
      <ul v-else class="posts">
        <li v-for="p in posts" :key="p.id" class="post" @click="openPost(p)">
          <div class="post-head">
            <span class="cat-badge" :class="'cat-' + p.category">{{ CAT_LABEL[p.category] || '闲聊' }}</span>
            <h2>{{ p.title }}</h2>
          </div>
          <p class="excerpt">{{ excerpt(p.content) }}</p>
          <div class="post-foot">
            <span class="author">{{ p.user.username }}</span>
            <span class="meta">{{ formatTime(p.createdAt) }}</span>
            <span class="meta">♥ {{ p.likes }}</span>
            <span class="meta">💬 {{ p.comments }}</span>
            <span class="meta">👁 {{ p.views }}</span>
          </div>
        </li>
      </ul>
      <button v-if="hasMore" class="btn ghost more" type="button" :disabled="loading" @click="loadPosts(false)">
        加载更多
      </button>
    </template>

    <template v-else>
      <button class="back" type="button" @click="back">← 返回广场</button>
      <article class="detail">
        <div class="post-head">
          <span class="cat-badge" :class="'cat-' + post.category">{{ CAT_LABEL[post.category] || '闲聊' }}</span>
          <h1>{{ post.title }}</h1>
        </div>
        <div class="post-foot">
          <span class="author">{{ post.user.username }}</span>
          <span class="meta">{{ formatTime(post.createdAt) }}</span>
          <span class="meta">👁 {{ post.views }}</span>
          <button class="like-btn" type="button" :class="{ on: post.liked }" @click="togglePostLike">
            ♥ {{ post.likes }}
          </button>
        </div>
        <p class="content">{{ post.content }}</p>
      </article>

      <section class="comments">
        <h3>评论 <span class="muted">{{ post.comments }}</span></h3>
        <div class="editor">
          <div v-if="replyTo" class="reply-bar">
            回复 <b>@{{ replyTo.user.username }}</b>
            <button type="button" @click="replyTo = null">取消</button>
          </div>
          <textarea
            v-model="commentText"
            class="input area"
            rows="3"
            maxlength="2000"
            :placeholder="auth.isLoggedIn ? '友善交流，支持 emoji…' : '登录后可以评论'"
            @focus="!auth.isLoggedIn && (ui.loginOpen = true)"
          />
          <div class="editor-foot">
            <div class="tools">
              <button class="emoji-btn" type="button" @click="emojiOpen = !emojiOpen">😀</button>
              <div v-if="emojiOpen" class="emoji-panel">
                <button v-for="e in EMOJIS" :key="e" type="button" @click="addEmoji(e)">{{ e }}</button>
              </div>
              <span class="muted">{{ commentText.length }}/2000</span>
            </div>
            <button class="btn primary" type="button" :disabled="posting || !commentText.trim()" @click="submitComment">
              {{ replyTo ? '回复' : '评论' }}
            </button>
          </div>
        </div>

        <div v-if="postLoading" class="empty">加载评论…</div>
        <div v-else-if="!topComments.length" class="empty">还没有评论，来说两句。</div>
        <ul v-else class="comment-list">
          <li v-for="c in topComments" :key="c.id" class="comment">
            <div class="c-head">
              <span class="author">{{ c.user.username }}</span>
              <span v-if="c.user.role !== 'user'" class="role">{{ c.user.role === 'super_admin' ? '超管' : '管理' }}</span>
              <span class="meta">{{ formatTime(c.createdAt) }}</span>
              <button class="link" type="button" :class="{ liked: c.liked }" @click="toggleCommentLike(c)">♥ {{ c.likes }}</button>
              <button class="link" type="button" @click="startReply(c)">回复</button>
            </div>
            <p class="c-content">{{ c.content }}</p>
            <ul v-if="repliesOf(c.id).length" class="replies">
              <li v-for="r in repliesOf(c.id)" :key="r.id" class="comment reply">
                <div class="c-head">
                  <span class="author">{{ r.user.username }}</span>
                  <span class="meta">{{ formatTime(r.createdAt) }}</span>
                  <button class="link" type="button" :class="{ liked: r.liked }" @click="toggleCommentLike(r)">♥ {{ r.likes }}</button>
                  <button class="link" type="button" @click="startReply(r)">回复</button>
                </div>
                <p class="c-content">{{ r.content }}</p>
              </li>
            </ul>
          </li>
        </ul>
      </section>
    </template>

    <div v-if="composerOpen" class="overlay" @click.self="composerOpen = false">
      <div class="composer">
        <div class="composer-head">
          <h2>发布帖子</h2>
          <button class="close" type="button" @click="composerOpen = false">✕</button>
        </div>
        <input v-model="form.title" class="input" maxlength="80" placeholder="标题（4–80 字）" />
        <div class="cats">
          <button
            v-for="c in CATS.slice(1)"
            :key="c.key"
            type="button"
            class="cat"
            :class="{ on: form.category === c.key }"
            @click="form.category = c.key"
          >
            {{ c.label }}
          </button>
        </div>
        <textarea v-model="form.content" class="input area" rows="10" maxlength="5000" placeholder="正文…" />
        <div class="composer-foot">
          <span class="muted">{{ form.content.length }}/5000</span>
          <button class="btn primary" type="button" :disabled="creating || form.title.trim().length < 4 || !form.content.trim()" @click="submitPost">
            发布
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.forum {
  padding: 0 22px 80px;
  max-width: 1080px;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 0 12px;
}
h1 {
  font-family: var(--serif);
  font-size: 26px;
  margin: 0 0 3px;
}
.head p {
  margin: 0;
  font-size: 12px;
}
.toolbar {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--line);
  padding-bottom: 10px;
}
.cats {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.cat {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 5px 12px;
  font-size: 12px;
}
.cat.on {
  background: linear-gradient(180deg, #7a5533, #5d3f24);
  border-color: #3d2a15;
  color: #f9eeda;
}
.tools {
  display: flex;
  align-items: center;
  gap: 6px;
}
.search {
  width: 180px;
  padding: 6px 10px;
}
.sort-btn {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 5px 10px;
  font-size: 11px;
}
.sort-btn.on {
  border-color: var(--gold);
  color: var(--gold-2);
  background: var(--gold-dim);
}
.posts {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.post {
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 12px;
  padding: 12px 14px;
  cursor: pointer;
  transition: border-color 0.14s, transform 0.14s;
}
.post:hover {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.post-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.post h2 {
  margin: 0;
  font-size: 15px;
}
.cat-badge {
  font-size: 10px;
  border-radius: 999px;
  padding: 1px 8px;
  border: 1px solid var(--line-2);
  color: var(--muted);
}
.cat-guide {
  color: #3f7a2f;
  border-color: rgba(63, 122, 47, 0.45);
}
.cat-deck {
  color: #2f5f9e;
  border-color: rgba(47, 95, 158, 0.45);
}
.cat-question {
  color: var(--gold-2);
  border-color: rgba(138, 90, 18, 0.45);
}
.cat-chat {
  color: var(--muted);
}
.excerpt {
  margin: 6px 0;
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.65;
}
.post-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11px;
  color: var(--muted-2);
}
.author {
  color: var(--gold-2);
  font-weight: 600;
}
.meta {
  color: var(--muted-2);
}
.more {
  display: block;
  margin: 16px auto 0;
}
.empty {
  padding: 40px 0;
  text-align: center;
  color: var(--muted);
  font-size: 13px;
}
.empty.error {
  color: var(--red);
  padding: 30px 0;
}
.back {
  margin: 14px 0 8px;
  border: 0;
  background: none;
  color: var(--gold-2);
  font-size: 12px;
}
.detail {
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 12px;
  padding: 16px 18px;
}
.detail h1 {
  font-size: 24px;
}
.detail .content {
  margin: 12px 0 0;
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-wrap;
  word-break: break-word;
}
.like-btn {
  margin-left: auto;
  border: 1px solid var(--line);
  background: var(--panel-2);
  color: var(--muted);
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 11px;
}
.like-btn.on,
.link.liked {
  color: var(--red);
  border-color: rgba(163, 59, 46, 0.5);
}
.comments {
  margin-top: 18px;
}
.comments h3 {
  font-family: var(--serif);
  font-size: 16px;
  margin: 0 0 8px;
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
  min-height: 72px;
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
.comment-list {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.comment {
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
.c-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
}
.role {
  font-size: 9px;
  border: 1px solid rgba(232, 180, 90, 0.4);
  color: var(--gold);
  border-radius: 999px;
  padding: 0 4px;
}
.link {
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 11px;
  padding: 0;
}
.link:hover,
.link.liked {
  color: var(--red);
}
.c-content {
  margin: 5px 0 0;
  font-size: 13px;
  line-height: 1.7;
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
.reply .c-content {
  font-size: 12.5px;
}
.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(20, 12, 4, 0.62);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 24px;
}
.composer {
  width: min(640px, 100%);
  max-height: 88vh;
  overflow: auto;
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.composer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.composer h2 {
  margin: 0;
  font-family: var(--serif);
  font-size: 18px;
}
.close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
}
.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
@media (max-width: 700px) {
  .forum {
    padding: 0 14px 60px;
  }
  .toolbar {
    flex-direction: column;
  }
  .search {
    width: 100%;
  }
}
</style>



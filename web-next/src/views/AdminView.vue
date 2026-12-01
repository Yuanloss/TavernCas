<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { formatTime } from '../utils/time';
import {
  adminComments,
  adminCreateUser,
  adminDeleteUser,
  adminFeedback,
  adminLogs,
  adminPatchComment,
  adminPatchFeedback,
  adminPatchUser,
  adminUsers,
  type AdminLog,
  type FeedbackItem,
} from '../api/cloud';
import type { Comment, User } from '../types';

const auth = useAuthStore();
const ui = useUiStore();

type Tab = 'feedback' | 'comments' | 'users' | 'logs';
const tab = ref<Tab>('feedback');
const loading = ref(false);
const error = ref('');

const feedback = ref<FeedbackItem[]>([]);
const comments = ref<Comment[]>([]);
const users = ref<User[]>([]);
const logs = ref<AdminLog[]>([]);

const statusFilter = ref('');
const userQuery = ref('');
const notes = ref<Record<number, string>>({});
const hiddenOnly = ref(false);
const userModal = ref(false);
const savingUser = ref(false);
const userForm = reactive({ id: 0, email: '', username: '', password: '', role: 'user', create: false });

const isAdmin = computed(() => auth.user?.role === 'admin' || auth.user?.role === 'super_admin');
const isSuper = computed(() => auth.user?.role === 'super_admin');

const CATEGORY: Record<string, string> = { data: '数据', art: '卡图', feature: '建议', other: '其它' };
const STATUS: Record<string, string> = {
  new: '待处理',
  processing: '处理中',
  resolved: '已解决',
  closed: '已关闭',
};
const ROLE: Record<string, string> = { user: '用户', admin: '管理员', super_admin: '超级管理员' };
const ACTION: Record<string, string> = {
  handle_feedback: '处理反馈',
  delete_comment: '删除评论',
  hide_comment: '隐藏评论',
  show_comment: '恢复评论',
  set_role: '调整角色',
  set_status: '调整状态',
  create_user: '创建账号',
  update_user: '修改账号',
  delete_user: '删除账号',
};


async function load() {
  if (!isAdmin.value) return;
  loading.value = true;
  error.value = '';
  try {
    const token = await auth.ensureAccess();
    if (tab.value === 'feedback') feedback.value = (await adminFeedback(token, statusFilter.value || undefined)).items;
    else if (tab.value === 'comments') comments.value = (await adminComments(token, hiddenOnly.value)).items;
    else if (tab.value === 'users') users.value = (await adminUsers(token, userQuery.value || undefined)).items;
    else logs.value = (await adminLogs(token)).items;
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败';
  } finally {
    loading.value = false;
  }
}

async function hideComment(c: Comment, hidden: boolean) {
  if (hidden && !confirm(`隐藏 ${c.user.username} 的留言？`)) return;
  try {
    const token = await auth.ensureAccess();
    await adminPatchComment(c.id, token, hidden);
    comments.value = comments.value.filter((x) => x.id !== c.id);
    ui.showToast(hidden ? '已隐藏留言' : '已恢复留言');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  }
}

async function toggleHiddenComments() {
  hiddenOnly.value = !hiddenOnly.value;
  await load();
}

async function setFeedbackStatus(f: FeedbackItem, status: string) {
  try {
    const token = await auth.ensureAccess();
    await adminPatchFeedback(f.id, token, { status });
    f.status = status;
    ui.showToast('状态已更新');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  }
}

async function saveNote(f: FeedbackItem) {
  try {
    const token = await auth.ensureAccess();
    const note = notes.value[f.id] ?? f.admin_note ?? '';
    await adminPatchFeedback(f.id, token, { admin_note: note });
    f.admin_note = note;
    ui.showToast('备注已保存');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  }
}

async function setRole(u: User, role: string) {
  if (!isSuper.value) return;
  try {
    const token = await auth.ensureAccess();
    const res = await adminPatchUser(u.id, token, { role });
    u.role = res.user.role;
    ui.showToast('角色已更新');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  }
}

async function setStatus(u: User, status: string) {
  try {
    const token = await auth.ensureAccess();
    const res = await adminPatchUser(u.id, token, { status });
    u.status = res.user.status;
    ui.showToast(status === 'active' ? '已解封' : '已封禁');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  }
}

function openCreateUser() {
  userForm.id = 0;
  userForm.email = '';
  userForm.username = '';
  userForm.password = '';
  userForm.role = 'user';
  userForm.create = true;
  userModal.value = true;
}

function openEditUser(u: User) {
  userForm.id = u.id;
  userForm.email = u.email;
  userForm.username = u.username;
  userForm.password = '';
  userForm.role = u.role;
  userForm.create = false;
  userModal.value = true;
}

async function saveUser() {
  if (!isSuper.value) return;
  const email = userForm.email.trim();
  const username = userForm.username.trim();
  if (!email || !username) {
    ui.showToast('邮箱和用户名不能为空', 'err');
    return;
  }
  if (userForm.create && userForm.password.length < 6) {
    ui.showToast('新账号密码至少 6 位', 'err');
    return;
  }
  if (!userForm.create && userForm.password && userForm.password.length < 6) {
    ui.showToast('新密码至少 6 位', 'err');
    return;
  }
  savingUser.value = true;
  try {
    const token = await auth.ensureAccess();
    if (userForm.create) {
      const res = await adminCreateUser(token, {
        email,
        username,
        password: userForm.password,
        role: userForm.role,
      });
      users.value.unshift(res.user);
      ui.showToast('账号已创建');
    } else {
      const body: { email: string; username: string; password?: string } = { email, username };
      if (userForm.password) body.password = userForm.password;
      const res = await adminPatchUser(userForm.id, token, body);
      const i = users.value.findIndex((x) => x.id === userForm.id);
      if (i >= 0) users.value[i] = { ...users.value[i], ...res.user };
      ui.showToast('账号信息已更新');
    }
    userModal.value = false;
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '保存失败', 'err');
  } finally {
    savingUser.value = false;
  }
}

function passwordNote() {
  ui.showToast('密码使用 scrypt 单向哈希，无法查看原文；可在「编辑」里重置密码');
}

async function removeUser(u: User) {
  if (!isSuper.value) return;
  if (!confirm(`删除账号 ${u.email}？此操作会保留其留言/评分但匿名化展示。`)) return;
  try {
    const token = await auth.ensureAccess();
    await adminDeleteUser(u.id, token);
    users.value = users.value.filter((x) => x.id !== u.id);
    ui.showToast('账号已删除');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  }
}

watch(tab, load);
watch(statusFilter, load);
onMounted(load);
</script>

<template>
  <section class="admin">
    <header class="head">
      <div>
        <h1>管理后台</h1>
        <p class="muted">
          当前身份：{{ ROLE[auth.user?.role || 'user'] }} · 处理反馈、评论、用户与日志
        </p>
      </div>
      <span v-if="isSuper" class="badge super">超级管理员</span>
    </header>

    <div v-if="!auth.isLoggedIn" class="empty">
      请先登录管理员账号
      <button class="btn primary" type="button" @click="ui.loginOpen = true">去登录</button>
    </div>
    <div v-else-if="!isAdmin" class="empty">当前账号没有管理员权限</div>

    <template v-else>
      <nav class="tabs">
        <button type="button" :class="{ active: tab === 'feedback' }" @click="tab = 'feedback'">反馈</button>
        <button type="button" :class="{ active: tab === 'comments' }" @click="tab = 'comments'">评论</button>
        <button type="button" :class="{ active: tab === 'users' }" @click="tab = 'users'">用户</button>
        <button type="button" :class="{ active: tab === 'logs' }" @click="tab = 'logs'">日志</button>
      </nav>

      <p v-if="error" class="err">{{ error }}</p>
      <p v-if="loading" class="muted small">加载中…</p>

      <!-- 反馈 -->
      <div v-if="tab === 'feedback'" class="pane">
        <div class="toolbar">
          <select v-model="statusFilter" class="select">
            <option value="">全部状态</option>
            <option value="new">待处理</option>
            <option value="processing">处理中</option>
            <option value="resolved">已解决</option>
            <option value="closed">已关闭</option>
          </select>
          <button class="btn ghost" type="button" @click="load()">刷新</button>
        </div>
        <div v-if="!feedback.length" class="empty">暂无反馈</div>
        <article v-for="f in feedback" :key="f.id" class="card-surface item">
          <div class="item-head">
            <span class="tag">{{ CATEGORY[f.category] || f.category }}</span>
            <span class="tag">{{ STATUS[f.status] || f.status }}</span>
            <span class="time">{{ formatTime(f.created_at) }}</span>
            <span v-if="f.contact" class="contact">联系：{{ f.contact }}</span>
            <select class="select mini" :value="f.status" @change="setFeedbackStatus(f, ($event.target as HTMLSelectElement).value)">
              <option value="new">待处理</option>
              <option value="processing">处理中</option>
              <option value="resolved">已解决</option>
              <option value="closed">已关闭</option>
            </select>
          </div>
          <p class="content">{{ f.content }}</p>
          <div class="note-row">
            <input
              class="input"
              :value="notes[f.id] ?? f.admin_note ?? ''"
              placeholder="处理备注…"
              @input="notes[f.id] = ($event.target as HTMLInputElement).value"
            />
            <button class="btn" type="button" @click="saveNote(f)">保存备注</button>
          </div>
        </article>
      </div>

      <!-- 评论 -->
      <div v-else-if="tab === 'comments'" class="pane">
        <div class="toolbar">
          <button class="btn ghost" type="button" @click="load()">刷新</button>
          <button class="btn ghost" type="button" @click="toggleHiddenComments">
            {{ hiddenOnly ? '查看正常评论' : '查看已隐藏' }}
          </button>
          <span class="muted small">{{ hiddenOnly ? '已隐藏的评论' : '正常显示的评论' }}</span>
        </div>
        <div v-if="!comments.length" class="empty">{{ hiddenOnly ? '没有已隐藏评论' : '暂无评论' }}</div>
        <div v-for="c in comments" :key="c.id" class="card-surface item">
          <div class="item-head">
            <b class="user">{{ c.user.username }}</b>
            <span class="tag">{{ ROLE[c.user.role] }}</span>
            <span class="muted">卡牌 {{ c.cardId }}</span>
            <span class="time">{{ formatTime(c.createdAt) }}</span>
            <button
              v-if="hiddenOnly"
              class="btn mini"
              type="button"
              @click="hideComment(c, false)"
            >
              恢复
            </button>
            <button
              v-else
              class="btn mini danger"
              type="button"
              @click="hideComment(c, true)"
            >
              隐藏
            </button>
          </div>
          <p class="content">{{ c.content }}</p>
        </div>
      </div>

      <!-- 用户 -->
      <div v-else-if="tab === 'users'" class="pane">
        <div class="toolbar">
          <input
            v-model="userQuery"
            class="input search"
            placeholder="搜索邮箱 / 用户名…"
            @keyup.enter="load()"
          />
          <button class="btn" type="button" @click="load()">搜索</button>
          <button v-if="isSuper" class="btn primary" type="button" @click="openCreateUser">新建账号</button>
          <span v-if="isSuper" class="muted small">密码为 scrypt 单向哈希，无法查看原文；可编辑重置。</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>邮箱</th>
                <th>用户名</th>
                <th>角色</th>
                <th>状态</th>
                <th>注册时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in users" :key="u.id">
                <td>{{ u.id }}</td>
                <td>{{ u.email }}</td>
                <td>{{ u.username }}</td>
                <td>
                  <select
                    class="select mini"
                    :value="u.role"
                    :disabled="!isSuper || u.role === 'super_admin'"
                    @change="setRole(u, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="user">用户</option>
                    <option value="admin">管理员</option>
                    <option v-if="u.role === 'super_admin'" value="super_admin">超级管理员</option>
                  </select>
                </td>
                <td>
                  <span class="tag" :class="u.status">{{ u.status === 'active' ? '正常' : u.status === 'banned' ? '封禁' : '已删除' }}</span>
                </td>
                <td class="muted">{{ formatTime(u.createdAt) }}</td>
                <td class="ops">
                  <button
                    v-if="u.status === 'active'"
                    class="btn mini danger"
                    type="button"
                    @click="setStatus(u, 'banned')"
                  >
                    封禁
                  </button>
                  <button v-else class="btn mini" type="button" @click="setStatus(u, 'active')">解封</button>
                  <template v-if="isSuper">
                    <button class="btn mini" type="button" @click="openEditUser(u)">编辑</button>
                    <button class="btn mini ghost" type="button" @click="passwordNote">密码</button>
                    <button
                      class="btn mini danger"
                      type="button"
                      :disabled="u.role === 'super_admin'"
                      @click="removeUser(u)"
                    >
                      删除
                    </button>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 日志 -->
      <div v-else class="pane">
        <div class="toolbar">
          <button class="btn ghost" type="button" @click="load()">刷新</button>
        </div>
        <div v-if="!logs.length" class="empty">暂无操作记录</div>
        <div v-for="l in logs" :key="l.id" class="card-surface item log">
          <span class="tag">{{ ACTION[l.action] || l.action }}</span>
          <span class="muted">{{ l.target }}</span>
          <span v-if="l.detail" class="muted">{{ l.detail }}</span>
          <span class="time">{{ formatTime(l.created_at) }}</span>
        </div>
      </div>
    </template>

    <div v-if="userModal" class="modal-mask" @click.self="userModal = false">
      <div class="modal-box">
        <header class="modal-head">
          <div>
            <h3>{{ userForm.create ? '新建账号' : '编辑账号' }}</h3>
            <p class="muted small">{{ userForm.create ? '超级管理员创建新用户' : '修改邮箱、用户名或重置密码' }}</p>
          </div>
          <button class="modal-x" type="button" aria-label="关闭" @click="userModal = false">✕</button>
        </header>
        <div class="form">
          <label>
            <span>邮箱</span>
            <input v-model="userForm.email" class="input" type="email" autocomplete="off" />
          </label>
          <label>
            <span>用户名</span>
            <input v-model="userForm.username" class="input" maxlength="30" autocomplete="off" />
          </label>
          <label v-if="userForm.create">
            <span>角色</span>
            <select v-model="userForm.role" class="select">
              <option value="user">用户</option>
              <option value="admin">管理员</option>
            </select>
          </label>
          <label>
            <span>{{ userForm.create ? '密码' : '重置密码（留空不改）' }}</span>
            <input
              v-model="userForm.password"
              class="input"
              type="password"
              autocomplete="new-password"
              :placeholder="userForm.create ? '至少 6 位' : '留空保持不变'"
            />
          </label>
          <p class="muted small">
            系统只保存 scrypt 单向哈希，无法查看原密码；忘记密码时在这里重置。
          </p>
        </div>
        <div class="modal-actions">
          <button class="btn ghost" type="button" @click="userModal = false">取消</button>
          <button class="btn primary" type="button" :disabled="savingUser" @click="saveUser">
            {{ savingUser ? '保存中…' : '保存' }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.admin {
  padding: 20px 22px 60px;
  max-width: 1150px;
  margin: 0 auto;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
h1 {
  font-family: var(--serif);
  font-size: 24px;
  margin: 0 0 4px;
}
.head p {
  margin: 0;
  font-size: 12px;
}
.badge.super {
  border: 1px solid rgba(232, 180, 90, 0.5);
  color: var(--gold);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 11px;
  height: fit-content;
}
.tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
}
.tabs button {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 6px 16px;
  font-size: 13px;
}
.tabs button.active {
  color: var(--gold-2);
  border-color: var(--gold);
  background: var(--gold-dim);
}
.pane {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
}
.select {
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--line-2);
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 12px;
}
.select.mini {
  padding: 3px 6px;
  font-size: 11px;
}
.search {
  max-width: 280px;
}
.item {
  padding: 12px 14px;
}
.item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
}
.tag {
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 1px 7px;
  color: var(--muted);
  font-size: 10px;
}
.tag.active {
  color: var(--green);
  border-color: rgba(123, 200, 108, 0.45);
}
.tag.banned {
  color: var(--red);
  border-color: rgba(224, 108, 117, 0.45);
}
.user {
  color: var(--gold-2);
}
.time {
  color: var(--muted-2);
}
.contact {
  color: var(--muted);
}
.item-head .select {
  margin-left: auto;
}
.content {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.note-row {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.note-row .input {
  flex: 1;
}
.log {
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: 12px;
  padding: 8px 12px;
}
.table-wrap {
  overflow: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
th,
td {
  text-align: left;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}
th {
  color: var(--muted);
  font-weight: 500;
}
.ops {
  display: flex;
  gap: 6px;
}
.btn.mini {
  padding: 3px 8px;
  font-size: 11px;
}
.btn.danger {
  border-color: rgba(224, 108, 117, 0.5);
  color: var(--red);
}
.btn.danger:hover {
  background: rgba(224, 108, 117, 0.12);
}
.err {
  color: var(--red);
  font-size: 12px;
}
.small {
  font-size: 12px;
}
.empty {
  padding: 50px 0;
  text-align: center;
  color: var(--muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(20, 12, 4, 0.62);
  backdrop-filter: blur(4px);
}
.modal-box {
  width: min(460px, 100%);
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.modal-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}
.modal-head h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 17px;
}
.modal-x {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--text);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 18px;
}
.form label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.form .input,
.form .select {
  width: 100%;
  box-sizing: border-box;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--line);
}
</style>




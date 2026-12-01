import type { Comment, ForumComment, ForumPost, RatingItem, RatingSummary, User } from '../types';

const BASE = (import.meta.env.VITE_CLOUD_BASE || 'https://58.87.104.12:8443').replace(/\/$/, '');

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code = 'error', status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface Options {
  method?: string;
  body?: unknown;
  token?: string | null;
}

async function call<T>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError('无法连接服务器，请检查网络', 'network', 0);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || data.ok === false) {
    const err = (data.error || {}) as { code?: string; message?: string };
    throw new ApiError(err.message || `请求失败（${res.status}）`, err.code || 'error', res.status);
  }
  return data as T;
}

export interface AuthResult {
  ok: true;
  user: User;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export const login = (email: string, password: string) =>
  call<AuthResult>('/api/auth/login', { method: 'POST', body: { email, password } });

export const register = (email: string, password: string, username: string) =>
  call<AuthResult>('/api/auth/register', {
    method: 'POST',
    body: { email, password, username },
  });

export const refresh = (refreshToken: string) =>
  call<AuthResult>('/api/auth/refresh', { method: 'POST', body: { refreshToken } });

export const me = (token: string) => call<{ ok: true; user: User }>('/api/auth/me', { token });

export const changePassword = (token: string, oldPassword: string, newPassword: string) =>
  call<{ ok: true; accessToken: string; refreshToken: string }>('/api/auth/password', {
    method: 'POST',
    token,
    body: { oldPassword, newPassword },
  });

export const getRating = (cardId: number, version: string, token?: string | null) =>
  call<{ ok: true; rating: RatingSummary }>(
    `/api/cards/${cardId}/rating?version=${encodeURIComponent(version)}`,
    { token }
  );

export const putRating = (
  cardId: number,
  score: number,
  version: string,
  token: string,
  body = ''
) =>
  call<{ ok: true; mine: { score: number; body?: string }; count: number; avg: number }>(
    `/api/cards/${cardId}/rating`,
    { method: 'PUT', token, body: { score, version, body } }
  );

export const getRatings = (
  cardId: number,
  version: string,
  sort: 'hot' | 'new' = 'hot',
  token?: string | null
) =>
  call<{ ok: true; rating: RatingSummary; items: RatingItem[] }>(
    `/api/cards/${cardId}/ratings?version=${encodeURIComponent(version)}&sort=${sort}`,
    { token }
  );

export const likeRating = (
  cardId: number,
  targetUserId: number,
  version: string,
  token: string
) =>
  call<{ ok: true; liked: boolean; likes: number }>(`/api/cards/${cardId}/rating/like`, {
    method: 'POST',
    token,
    body: { targetUserId, version },
  });

export const deleteRating = (cardId: number, version: string, token: string) =>
  call<{ ok: true }>(`/api/cards/${cardId}/rating?version=${encodeURIComponent(version)}`, {
    method: 'DELETE',
    token,
  });

export const getComments = (
  cardId: number,
  version: string,
  cursor?: number | null,
  limit = 30
) =>
  call<{ ok: true; items: Comment[]; nextCursor: number | null }>(
    `/api/cards/${cardId}/comments?version=${encodeURIComponent(version)}&limit=${limit}${
      cursor ? `&cursor=${cursor}` : ''
    }`
  );

export const postComment = (
  cardId: number,
  content: string,
  version: string,
  token: string,
  parentId?: number | null
) =>
  call<{ ok: true; comment: Comment }>(`/api/cards/${cardId}/comments`, {
    method: 'POST',
    token,
    body: { content, version, parentId: parentId || null },
  });

export const deleteComment = (id: number, token: string) =>
  call<{ ok: true }>(`/api/comments/${id}`, { method: 'DELETE', token });

export const likeComment = (id: number, token: string) =>
  call<{ ok: true; liked: boolean; likes: number }>(`/api/comments/${id}/like`, {
    method: 'POST',
    token,
  });

// ---------- 交流广场 ----------
export const getForumPosts = (params: {
  category?: string;
  sort?: 'hot' | 'new';
  q?: string;
  limit?: number;
  offset?: number;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.sort) qs.set('sort', params.sort);
  if (params.q) qs.set('q', params.q);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.offset) qs.set('offset', String(params.offset));
  return call<{ ok: true; items: ForumPost[] }>(`/api/forum/posts?${qs.toString()}`);
};

export const getForumPost = (id: number) =>
  call<{ ok: true; post: ForumPost; comments: ForumComment[] }>(`/api/forum/posts/${id}`);

export const createForumPost = (
  token: string,
  body: { title: string; content: string; category: string }
) =>
  call<{ ok: true; post: ForumPost }>('/api/forum/posts', { method: 'POST', token, body });

export const createForumComment = (
  postId: number,
  content: string,
  token: string,
  parentId?: number | null
) =>
  call<{ ok: true; comment: ForumComment }>(`/api/forum/posts/${postId}/comments`, {
    method: 'POST',
    token,
    body: { content, parentId: parentId || null },
  });

export const likeForumPost = (id: number, token: string) =>
  call<{ ok: true; liked: boolean; likes: number }>(`/api/forum/posts/${id}/like`, {
    method: 'POST',
    token,
  });

export const likeForumComment = (id: number, token: string) =>
  call<{ ok: true; liked: boolean; likes: number }>(`/api/forum/comments/${id}/like`, {
    method: 'POST',
    token,
  });

export const deleteForumPost = (id: number, token: string) =>
  call<{ ok: true }>(`/api/forum/posts/${id}`, { method: 'DELETE', token });

export const postFeedback = (content: string, category = 'other', contact = '') =>
  call<{ ok: true }>('/api/feedback', {
    method: 'POST',
    body: { content, category, contact },
  });

// ---------- 管理 ----------
export interface FeedbackItem {
  id: number;
  user_id: number | null;
  contact: string | null;
  category: string;
  content: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminLog {
  id: number;
  admin_id: number | null;
  action: string;
  target: string | null;
  detail: string | null;
  created_at: string;
}

export const adminComments = (token: string, hidden = false) =>
  call<{ ok: true; items: Comment[] }>(`/api/admin/comments${hidden ? '?status=hidden' : ''}`, { token });

export const adminPatchComment = (id: number, token: string, hidden: boolean) =>
  call<{ ok: true; hidden: boolean }>(`/api/admin/comments/${id}`, { method: 'PATCH', token, body: { hidden } });

export const adminDeleteComment = (id: number, token: string) =>
  call<{ ok: true }>(`/api/admin/comments/${id}`, { method: 'DELETE', token });

export const adminFeedback = (token: string, status?: string) =>
  call<{ ok: true; items: FeedbackItem[] }>(
    `/api/admin/feedback${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    { token }
  );

export const adminPatchFeedback = (
  id: number,
  token: string,
  body: { status?: string; admin_note?: string }
) => call<{ ok: true }>(`/api/admin/feedback/${id}`, { method: 'PATCH', token, body });

export const adminUsers = (token: string, q?: string) =>
  call<{ ok: true; items: User[] }>(
    `/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    { token }
  );

export const adminPatchUser = (
  id: number,
  token: string,
  body: { role?: string; status?: string; email?: string; username?: string; password?: string }
) => call<{ ok: true; user: User }>(`/api/admin/users/${id}`, { method: 'PATCH', token, body });

export const adminCreateUser = (
  token: string,
  body: { email: string; username: string; password: string; role?: string }
) => call<{ ok: true; user: User }>('/api/admin/users', { method: 'POST', token, body });

export const adminDeleteUser = (id: number, token: string) =>
  call<{ ok: true }>(`/api/admin/users/${id}`, { method: 'DELETE', token });

export const adminLogs = (token: string) =>
  call<{ ok: true; items: AdminLog[] }>('/api/admin/logs', { token });


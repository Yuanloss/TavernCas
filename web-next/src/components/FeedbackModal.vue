<script setup lang="ts">
import { ref } from 'vue';
import { useUiStore } from '../stores/ui';
import { postFeedback } from '../api/cloud';

const ui = useUiStore();
const category = ref('other');
const content = ref('');
const contact = ref('');
const submitting = ref(false);

async function submit() {
  const text = content.value.trim();
  if (!text) return;
  submitting.value = true;
  try {
    await postFeedback(text, category.value, contact.value.trim());
    ui.feedbackOpen = false;
    content.value = '';
    ui.showToast('反馈已提交，感谢！');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '提交失败', 'err');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="overlay" @click.self="ui.feedbackOpen = false">
    <div class="modal card-surface">
      <h3>反馈意见</h3>
      <p class="muted hint">数据错误、卡图缺失、功能建议都可以提；不登录也能提交。</p>

      <label class="field">
        <span>分类</span>
        <select v-model="category" class="input">
          <option value="data">数据错误</option>
          <option value="art">卡图缺失/错误</option>
          <option value="feature">功能建议</option>
          <option value="other">其它</option>
        </select>
      </label>

      <label class="field">
        <span>内容</span>
        <textarea v-model="content" class="input area" rows="4" maxlength="4000" placeholder="请描述具体问题或建议…" />
      </label>

      <label class="field">
        <span>联系方式（可选）</span>
        <input v-model="contact" class="input" maxlength="120" placeholder="邮箱 / QQ，便于回复" />
      </label>

      <button class="btn primary" type="button" :disabled="submitting || !content.trim()" @click="submit">
        {{ submitting ? '提交中…' : '提交反馈' }}
      </button>
      <button class="close" type="button" aria-label="关闭" @click="ui.feedbackOpen = false">✕</button>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  background: rgba(4, 6, 10, 0.66);
  backdrop-filter: blur(3px);
}
.modal {
  position: relative;
  width: min(420px, calc(100vw - 32px));
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 18px;
}
.hint {
  margin: 0;
  font-size: 12px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.area {
  resize: vertical;
  min-height: 90px;
}
.close {
  position: absolute;
  top: 10px;
  right: 10px;
  background: none;
  border: 0;
  color: var(--muted);
  font-size: 14px;
}
</style>

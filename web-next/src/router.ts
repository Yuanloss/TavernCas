import { createRouter, createWebHashHistory } from 'vue-router';
import LibraryView from './views/LibraryView.vue';
import AboutView from './views/AboutView.vue';
import PatchView from './views/PatchView.vue';
import ListsView from './views/ListsView.vue';
import MechanicsView from './views/MechanicsView.vue';
import AdminView from './views/AdminView.vue';
import ForumView from './views/ForumView.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'library', component: LibraryView },
    { path: '/forum', name: 'forum', component: ForumView },
    { path: '/patch', name: 'patch', component: PatchView },
    { path: '/lists', name: 'lists', component: ListsView },
    { path: '/mechanics', name: 'mechanics', component: MechanicsView },
    { path: '/admin', name: 'admin', component: AdminView },
    { path: '/about', name: 'about', component: AboutView },
  ],
});


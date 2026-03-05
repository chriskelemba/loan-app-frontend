import { createRouter, createWebHistory } from 'vue-router'
import SpreadsheetPreviewPage from '@/views/SpreadsheetPreviewPage.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'spreadsheet-preview',
      component: SpreadsheetPreviewPage,
    },
  ],
})

export default router

import { createRouter, createWebHistory } from 'vue-router'
import SpreadsheetPreviewPage from '@/views/SpreadsheetPreviewPage.vue'
import DatabaseDataPage from '@/views/DatabaseDataPage.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'spreadsheet-preview',
      component: SpreadsheetPreviewPage,
    },
    {
      path: '/database-browser',
      name: 'database-browser',
      component: DatabaseDataPage,
    },
  ],
})

export default router

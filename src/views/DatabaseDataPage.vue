<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { fetchDatabases, fetchTableRecords, truncateTargetTable } from '@/services/importApi'

const loadingMeta = ref(false)
const loadingData = ref(false)
const loadingTruncate = ref(false)
const errorMessage = ref('')
const actionMessage = ref('')
const tableQuery = ref('')
const selectedTable = ref('')
const page = ref(1)
const perPage = ref(25)

const databasesData = ref(null)
const recordsData = ref(null)

const importableTables = computed(() => databasesData.value?.tables || {})
const tableNames = computed(() => Object.keys(importableTables.value).sort((a, b) => a.localeCompare(b)))
const filteredTables = computed(() => {
  const query = String(tableQuery.value || '').trim().toLowerCase()
  if (!query) return tableNames.value
  return tableNames.value.filter((name) => name.toLowerCase().includes(query))
})
const rows = computed(() => {
  const value = recordsData.value?.rows || []
  return Array.isArray(value) ? value : []
})
const columns = computed(() => {
  const set = new Set()
  rows.value.forEach((row) => {
    Object.keys(row || {}).forEach((key) => set.add(key))
  })
  return Array.from(set)
})
const pagination = computed(() => recordsData.value?.pagination || null)
const hasPrev = computed(() => Number(pagination.value?.page || 1) > 1)
const hasNext = computed(() => Number(pagination.value?.page || 1) < Number(pagination.value?.total_pages || 1))

function formatValue(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

async function loadMeta() {
  loadingMeta.value = true
  errorMessage.value = ''
  try {
    const response = await fetchDatabases({ baseUrl: '' })
    databasesData.value = response?.data || {}
    if (!selectedTable.value) {
      selectedTable.value = tableNames.value.includes('loans') ? 'loans' : (tableNames.value[0] || '')
    }
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to load database metadata.'
  } finally {
    loadingMeta.value = false
  }
}

async function loadRecords() {
  if (!selectedTable.value) return
  loadingData.value = true
  errorMessage.value = ''
  actionMessage.value = ''
  try {
    const response = await fetchTableRecords({
      table: selectedTable.value,
      page: page.value,
      perPage: perPage.value,
      baseUrl: '',
    })
    recordsData.value = response?.data || null
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to load table records.'
  } finally {
    loadingData.value = false
  }
}

async function truncateCurrentTable() {
  if (!selectedTable.value) return
  const confirmed = window.confirm(`This will remove all records in '${selectedTable.value}'. Continue?`)
  if (!confirmed) return

  loadingTruncate.value = true
  errorMessage.value = ''
  actionMessage.value = ''
  try {
    const response = await truncateTargetTable({
      table: selectedTable.value,
      baseUrl: '',
    })
    actionMessage.value = response?.message || `Table '${selectedTable.value}' truncated successfully.`
    page.value = 1
    await loadRecords()
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to truncate table.'
  } finally {
    loadingTruncate.value = false
  }
}

function nextPage() {
  if (!hasNext.value) return
  page.value += 1
}

function prevPage() {
  if (!hasPrev.value) return
  page.value -= 1
}

watch([selectedTable, perPage], () => {
  page.value = 1
  loadRecords()
})

watch(page, () => {
  loadRecords()
})

onMounted(async () => {
  await loadMeta()
  await loadRecords()
})
</script>

<template>
  <main class="page">
    <section class="panel">
      <div class="panel-header panel-header--between">
        <h1 class="panel-title">Database Browser</h1>
        <span class="panel-sub">Connection: <strong>{{ databasesData?.selected_connection || 'n/a' }}</strong></span>
      </div>
      <div class="panel-body">
        <div class="row">
          <label class="field field--grow">
            <span class="field-label">Search Table</span>
            <input v-model="tableQuery" type="text" class="input input--mono" placeholder="Type table name..." />
          </label>
          <label class="field field--grow">
            <span class="field-label">Table</span>
            <select v-model="selectedTable" class="input input--select">
              <option v-for="name in filteredTables" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <label class="field field--xs">
            <span class="field-label">Rows/Page</span>
            <select v-model.number="perPage" class="input input--select">
              <option :value="10">10</option>
              <option :value="25">25</option>
              <option :value="50">50</option>
              <option :value="100">100</option>
            </select>
          </label>
          <button type="button" class="btn btn--default" :disabled="loadingData || loadingMeta" @click="loadRecords">
            {{ loadingData ? 'Loading...' : 'Refresh' }}
          </button>
          <button type="button" class="btn btn--danger" :disabled="loadingTruncate || !selectedTable" @click="truncateCurrentTable">
            {{ loadingTruncate ? 'Truncating...' : 'Truncate Table' }}
          </button>
        </div>
        <div v-if="errorMessage" class="alert alert--error">{{ errorMessage }}</div>
        <div v-if="actionMessage" class="alert alert--success">{{ actionMessage }}</div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header panel-header--between">
        <h2 class="panel-title">{{ selectedTable || 'Table Data' }}</h2>
        <span class="panel-sub" v-if="pagination">
          Total: <strong>{{ pagination.total }}</strong> · Page <strong>{{ pagination.page }}</strong> of <strong>{{ pagination.total_pages }}</strong>
        </span>
      </div>
      <div class="panel-body">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th v-for="col in columns" :key="`head-${col}`">{{ col }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in rows" :key="`row-${idx}`">
                <td v-for="col in columns" :key="`${idx}-${col}`">{{ formatValue(row?.[col]) }}</td>
              </tr>
              <tr v-if="!rows.length && !loadingData">
                <td :colspan="Math.max(1, columns.length)" class="empty-cell">No data found.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="row row--end">
          <button type="button" class="btn btn--default" :disabled="loadingData || !hasPrev" @click="prevPage">Previous</button>
          <button type="button" class="btn btn--default" :disabled="loadingData || !hasNext" @click="nextPage">Next</button>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.page { max-width: 1240px; margin: 0 auto; padding: 22px 18px 52px; display: grid; gap: 14px; }
.panel { background: rgba(255, 255, 255, 0.94); border: 1px solid #d9e2ee; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 26px rgba(18, 34, 56, 0.08); }
.panel-header { display: flex; align-items: baseline; gap: 12px; padding: 13px 16px; border-bottom: 1px solid #e4ebf3; background: linear-gradient(180deg, #fbfcfe 0%, #f6f9fc 100%); flex-wrap: wrap; }
.panel-header--between { justify-content: space-between; }
.panel-title { margin: 0; font-size: 13px; font-weight: 800; color: #13233b; letter-spacing: 0.01em; }
h1.panel-title { font-size: 15px; }
.panel-sub { font-size: 12px; color: #7a8899; }
.panel-body { padding: 15px 16px; display: grid; gap: 13px; }
.row { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
.row--end { justify-content: flex-end; }
.field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.field--grow { flex: 1; min-width: 160px; }
.field--xs { width: 110px; }
.field-label { font-size: 11px; font-weight: 600; color: #5a6a7e; letter-spacing: 0.03em; text-transform: uppercase; }
.input { font-family: inherit; font-size: 13px; color: #1a2233; background: #fff; border: 1px solid #c7d3e3; border-radius: 8px; padding: 7px 10px; outline: none; width: 100%; height: 34px; }
.input--mono { font-family: 'SF Mono', 'Fira Code', monospace; font-size: 12px; }
.input--select { appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%235a6a7e'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 9px center; padding-right: 26px; cursor: pointer; }
.btn { display: inline-flex; align-items: center; height: 34px; padding: 0 14px; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; border: 1px solid transparent; cursor: pointer; white-space: nowrap; }
.btn--default { background: #fff; border-color: #c7d3e3; color: #334a67; }
.btn--danger { background: linear-gradient(180deg, #c03528 0%, #a4281e 100%); border-color: #a4281e; color: #fff; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.alert { padding: 9px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; border: 1px solid transparent; }
.alert--error { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
.alert--success { background: #f0fdf4; border-color: #86efac; color: #166534; }
.table-wrap { border: 1px solid #dde6f2; border-radius: 10px; overflow: auto; background: #fff; max-height: 66vh; }
.data-table { width: max-content; min-width: 100%; border-collapse: collapse; font-size: 12px; }
.data-table th { background: #fafbfc; color: #5a6a7e; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; padding: 8px 12px; border-bottom: 1px solid #dde3ec; text-align: left; white-space: nowrap; position: sticky; top: 0; z-index: 1; }
.data-table td { padding: 8px 12px; border-bottom: 1px solid #eaedf2; color: #1a2233; vertical-align: top; white-space: pre-wrap; max-width: 320px; word-break: break-word; }
.empty-cell { text-align: center; color: #7a8899; }
@media (max-width: 720px) { .row { flex-direction: column; } .field--xs { width: 100%; } }
</style>

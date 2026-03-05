<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { fetchImportTemplate, previewImport, runImport, truncateTargetTable } from '@/services/importApi'

const selectedFile = ref(null)
const headerRow = ref(null)

const loadingTemplate = ref(false)
const loadingPreview = ref(false)
const loadingRun = ref(false)
const loadingTruncate = ref(false)
const errorMessage = ref('')
const actionMessage = ref('')
const validationSuccessMessage = ref('')

const templateData = ref(null)
const selectedTable = ref('')
const manualTableMode = ref(false)
const manualTableName = ref('')

const previewData = ref(null)
const mappedColumns = ref([])
const runResult = ref(null)

const importableTables = computed(() => templateData.value?.tables || {})
const tableNames = computed(() => Object.keys(importableTables.value).sort((a, b) => a.localeCompare(b)))
const effectiveTable = computed(() => {
  if (manualTableMode.value) return String(manualTableName.value || '').trim()
  return String(selectedTable.value || '').trim()
})

const availableColumns = computed(() => {
  const table = effectiveTable.value
  if (!table) return []
  const fromTemplate = importableTables.value?.[table]?.columns || []
  return Array.isArray(fromTemplate) ? fromTemplate : []
})

const requiredColumns = computed(() => {
  const table = effectiveTable.value
  if (!table) return []
  const required = importableTables.value?.[table]?.required || []
  return Array.isArray(required) ? required : []
})

const mappingValidation = computed(() => previewData.value?.mapping_validation || null)
const canImport = computed(() => previewData.value?.can_import === true)
const gridRows = computed(() => previewData.value?.grid?.rows || [])
const columnLabels = computed(() => previewData.value?.grid?.column_labels || [])
const gridHasRichFormatting = computed(() =>
  gridRows.value.some((row) =>
    (row?.cells || []).some((cell) =>
      Boolean(cell && typeof cell === 'object' && (cell.style || cell.rowspan || cell.colspan || cell.skip)),
    ),
  ),
)

const selectedMap = computed(() => {
  const map = {}
  for (const row of mappedColumns.value) {
    if (!row.included) continue
    const sourceHeader = String(row.sourceHeader || '').trim()
    const targetColumn = String(row.targetColumn || '').trim()
    if (!sourceHeader || !targetColumn) continue
    map[sourceHeader] = targetColumn
  }
  return map
})

function normalizeKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function cellValue(cell) {
  if (cell && typeof cell === 'object' && cell.skip) return ''
  if (cell && typeof cell === 'object' && 'value' in cell) return cell.value ?? ''
  return cell ?? ''
}

function shouldRenderCell(cell) {
  return !cell?.skip
}

const visibleColumnIndexes = computed(() => columnLabels.value.map((_, idx) => idx))
const visibleColumnLabels = computed(() => columnLabels.value)
const visibleGridRows = computed(() => gridRows.value)

function cellColSpan(cell) {
  const span = Number(cell?.colspan || 1)
  return Number.isFinite(span) && span > 1 ? span : 1
}

function cellRowSpan(cell) {
  const span = Number(cell?.rowspan || 1)
  return Number.isFinite(span) && span > 1 ? span : 1
}

function cellInlineStyle(cell) {
  if (!cell || typeof cell !== 'object') return {}
  const fontFamily = cell?.style?.font_family
  const fontSizePt = Number(cell?.style?.font_size_pt)
  const borders = cell?.style?.borders || {}
  const borderCss = (side) => {
    const edge = borders?.[side]
    if (!edge) return undefined
    const width = edge?.width || '1px'
    const style = edge?.style || 'solid'
    const color = edge?.color || '#c0c8d4'
    return `${width} ${style} ${color}`
  }
  return {
    backgroundColor: cell?.style?.background_color || undefined,
    fontWeight: cell?.style?.bold ? 700 : undefined,
    color: cell?.style?.color || undefined,
    fontStyle: cell?.style?.italic ? 'italic' : undefined,
    textDecoration: cell?.style?.underline ? 'underline' : undefined,
    fontFamily: fontFamily ? `"${fontFamily}", sans-serif` : undefined,
    fontSize: Number.isFinite(fontSizePt) ? `${(fontSizePt * 1.3333).toFixed(1)}px` : undefined,
    borderTop: borderCss('top'),
    borderRight: borderCss('right'),
    borderBottom: borderCss('bottom'),
    borderLeft: borderCss('left'),
    textAlign: cell?.style?.align || undefined,
    verticalAlign: cell?.style?.valign || undefined,
  }
}

function makeHeadersUnique(headers) {
  const seen = new Map()
  return headers.map((header) => {
    const base = String(header || '').trim() || 'column'
    if (!seen.has(base)) { seen.set(base, 1); return base }
    const next = seen.get(base) + 1
    seen.set(base, next)
    return `${base} (${next})`
  })
}

function suggestColumn(sourceHeader) {
  const lookup = new Map(availableColumns.value.map((col) => [normalizeKey(col), col]))
  return lookup.get(normalizeKey(sourceHeader)) || ''
}

function resetPreviewState() {
  previewData.value = null
  headerRow.value = null
  mappedColumns.value = []
  runResult.value = null
}

function onFileChange(event) {
  selectedFile.value = event?.target?.files?.[0] || null
  errorMessage.value = ''
  actionMessage.value = ''
  validationSuccessMessage.value = ''
  resetPreviewState()
}

function buildMappingsFromHeaderRow(rowNumber) {
  const row = gridRows.value.find((item) => Number(item?.row_number) === Number(rowNumber))
  if (!row) return
  headerRow.value = Number(rowNumber)
  const rawHeaders = []
  const positions = []
  ;(row?.cells || []).forEach((cell, colIndex) => {
    if (cell?.skip) return
    const value = String(cellValue(cell) || '').trim()
    if (!value) return
    rawHeaders.push(value)
    positions.push(colIndex)
  })
  const uniqueHeaders = makeHeadersUnique(rawHeaders)
  mappedColumns.value = uniqueHeaders.map((sourceHeader, idx) => {
    const target = suggestColumn(sourceHeader)
    return {
      included: true,
      sourceHeader,
      targetColumn: target,
      columnLabel: String(columnLabels.value?.[positions[idx]] || ''),
    }
  })
}

function includeAllMappings() {
  mappedColumns.value.forEach((row) => { row.included = true })
}

function excludeAllMappings() {
  mappedColumns.value.forEach((row) => { row.included = false })
}

function toApiPayload() {
  return {
    file: selectedFile.value,
    table: effectiveTable.value,
    columnMap: selectedMap.value,
    headerRow: headerRow.value,
    sampleRows: 20,
    sheetIndex: 0,
    baseUrl: '',
  }
}

async function loadTemplate() {
  loadingTemplate.value = true
  errorMessage.value = ''
  try {
    const response = await fetchImportTemplate('')
    templateData.value = response?.data || {}
    if (!manualTableMode.value && !selectedTable.value) {
      selectedTable.value = tableNames.value.includes('loans') ? 'loans' : (tableNames.value[0] || '')
    }
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to load import template.'
  } finally {
    loadingTemplate.value = false
  }
}

async function uploadAndPreview() {
  if (!selectedFile.value) { errorMessage.value = 'Select a file first.'; return }
  if (!effectiveTable.value) { errorMessage.value = 'Select a target table first.'; return }
  loadingPreview.value = true
  errorMessage.value = ''
  actionMessage.value = ''
  validationSuccessMessage.value = ''
  runResult.value = null
  try {
    const response = await previewImport(toApiPayload())
    previewData.value = response?.data || null
    if (!headerRow.value && Number(previewData.value?.header_row) > 0) {
      buildMappingsFromHeaderRow(Number(previewData.value.header_row))
    }
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to preview import.'
  } finally {
    loadingPreview.value = false
  }
}

async function validateMappings() {
  if (!selectedFile.value || !effectiveTable.value) return
  loadingPreview.value = true
  errorMessage.value = ''
  actionMessage.value = ''
  validationSuccessMessage.value = ''
  try {
    const response = await previewImport(toApiPayload())
    previewData.value = response?.data || null
    const validationErrors = previewData.value?.mapping_validation?.errors || []
    if (Array.isArray(validationErrors) && validationErrors.length === 0) {
      validationSuccessMessage.value = 'Validation successful'
    }
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to validate mappings.'
  } finally {
    loadingPreview.value = false
  }
}

async function runImportNow() {
  if (!selectedFile.value || !effectiveTable.value) return
  loadingRun.value = true
  errorMessage.value = ''
  actionMessage.value = ''
  validationSuccessMessage.value = ''
  runResult.value = null
  try {
    const response = await runImport({
      file: selectedFile.value,
      table: effectiveTable.value,
      columnMap: selectedMap.value,
      headerRow: headerRow.value,
      sheetIndex: 0,
      baseUrl: '',
    })
    runResult.value = { message: response?.message || 'Import completed.', data: response?.data || null }
  } catch (error) {
    errorMessage.value = error?.message || 'Import failed.'
  } finally {
    loadingRun.value = false
  }
}

async function truncateCurrentTable() {
  if (!effectiveTable.value) return

  loadingTruncate.value = true
  errorMessage.value = ''
  actionMessage.value = ''
  validationSuccessMessage.value = ''

  try {
    const response = await truncateTargetTable({
      table: effectiveTable.value,
      baseUrl: '',
    })

    actionMessage.value = response?.message || `Table '${effectiveTable.value}' truncated successfully.`
    runResult.value = null
  } catch (error) {
    errorMessage.value = error?.message || 'Failed to truncate table.'
  } finally {
    loadingTruncate.value = false
  }
}

watch([selectedTable, manualTableMode, manualTableName], () => {
  if (mappedColumns.value.length === 0) return
  mappedColumns.value = mappedColumns.value.map((row) => {
    const suggested = suggestColumn(row.sourceHeader)
    return { ...row, targetColumn: row.targetColumn || suggested }
  })
})

onMounted(() => { loadTemplate() })
</script>

<template>
  <main class="page">

    <!-- ── CONFIG ── -->
    <section class="panel">
      <div class="panel-header">
        <h1 class="panel-title">Excel Import</h1>
      </div>

      <div class="panel-body">
        <div class="form-row">
          <label class="field field--grow">
            <span class="field-label">Spreadsheet</span>
            <div class="file-wrap">
              <input type="file" accept=".csv,.txt,.xlsx" id="file-pick" class="file-hidden" @change="onFileChange" />
              <label for="file-pick" class="file-label">
                <svg class="file-icon" viewBox="0 0 16 16" fill="none"><path d="M3 2h7l3 3v9H3V2z" stroke="currentColor" stroke-width="1.2"/><path d="M10 2v3h3" stroke="currentColor" stroke-width="1.2"/></svg>
                <span>{{ selectedFile ? selectedFile.name : 'Choose file (.csv, .xlsx, .txt)' }}</span>
              </label>
            </div>
          </label>
        </div>

        <div class="form-row">
          <div class="field field--auto">
            <span class="field-label">&nbsp;</span>
            <label class="checkbox-row">
              <input v-model="manualTableMode" type="checkbox" class="checkbox" />
              <span>Manual table name</span>
            </label>
          </div>
          <label class="field field--grow">
            <span class="field-label">Target Table</span>
            <input v-if="manualTableMode" v-model="manualTableName" type="text" placeholder="e.g. loans" class="input input--mono" />
            <select v-else v-model="selectedTable" class="input input--select">
              <option v-for="t in tableNames" :key="t" :value="t">{{ t }}</option>
            </select>
          </label>
        </div>

        <div class="form-row form-row--actions">
          <button type="button" class="btn btn--primary" :disabled="loadingPreview" @click="uploadAndPreview">
            <span v-if="loadingPreview" class="spinner spinner--white"></span>
            {{ loadingPreview ? 'Previewing…' : 'Upload + Preview' }}
          </button>
        </div>

        <div v-if="errorMessage" class="alert alert--error">{{ errorMessage }}</div>
        <div v-if="actionMessage" class="alert alert--success">{{ actionMessage }}</div>
      </div>
    </section>

    <!-- ── PREVIEW ── -->
    <section v-if="previewData" class="panel">
      <div class="panel-header panel-header--between">
        <h2 class="panel-title">Preview</h2>
        <div class="meta-row">
          <span class="meta-item">table: <strong>{{ previewData.table }}</strong></span>
          <span class="meta-sep">·</span>
          <span class="meta-item">header row: <strong>{{ previewData.header_row }}</strong></span>
          <span class="meta-sep">·</span>
          <span class="meta-item" :class="previewData.can_import ? 'meta-ok' : 'meta-warn'">
            {{ previewData.can_import ? '✓ ready to import' : '⚠ not ready' }}
          </span>
        </div>
      </div>

      <div v-if="requiredColumns.length" class="panel-notice">
        Required columns: {{ requiredColumns.join(', ') }}
      </div>
      <div v-if="!gridHasRichFormatting" class="panel-notice panel-notice--muted">
        Plain values only — styles and merged cells render automatically once provided by backend grid metadata.
      </div>

      <div class="excel-scroll">
        <table class="excel-table">
          <colgroup>
            <col class="col-idx" />
            <col v-for="col in visibleColumnLabels" :key="`col-${col}`" class="col-data" />
          </colgroup>
          <thead>
            <tr>
              <th class="excel-th excel-th--corner">#</th>
              <th v-for="col in visibleColumnLabels" :key="col" class="excel-th excel-th--col">{{ col }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in visibleGridRows"
              :key="row.row_number"
              :class="{ 'excel-row--selected': Number(headerRow) === Number(row.row_number) }"
            >
              <td class="excel-td excel-td--idx">
                <button type="button" class="row-btn" @click="buildMappingsFromHeaderRow(row.row_number)">
                  {{ row.row_number }}
                </button>
              </td>
              <template v-for="idx in visibleColumnIndexes" :key="`${row.row_number}-${idx}`">
                <td
                  v-if="shouldRenderCell(row.cells?.[idx])"
                  class="excel-td excel-td--cell"
                  :colspan="cellColSpan(row.cells?.[idx])"
                  :rowspan="cellRowSpan(row.cells?.[idx])"
                  :style="cellInlineStyle(row.cells?.[idx])"
                >{{ cellValue(row.cells?.[idx]) }}</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ── MAPPING ── -->
    <section v-if="mappedColumns.length" class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Column Mapping</h2>
        <span class="panel-sub">Target table: <strong>{{ effectiveTable }}</strong></span>
      </div>

      <div class="panel-body">
        <div class="mapping-actions">
          <button type="button" class="btn btn--default btn--sm" @click="includeAllMappings">Include All</button>
          <button type="button" class="btn btn--default btn--sm" @click="excludeAllMappings">Exclude All</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th class="th-use">Use</th>
                <th>Source Header</th>
                <th>Target Column</th>
                <th class="th-actions">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, idx) in mappedColumns"
                :key="`${row.sourceHeader}-${idx}`"
                :class="{ 'tr--muted': !row.included }"
              >
                <td class="td-center">
                  <input v-model="row.included" type="checkbox" class="checkbox" />
                </td>
                <td>
                  <span class="source-name">{{ row.sourceHeader }}</span>
                  <span v-if="row.columnLabel" class="source-sub">{{ row.columnLabel }}</span>
                </td>
                <td>
                  <select v-if="availableColumns.length" v-model="row.targetColumn" class="input input--select input--sm">
                    <option value="">— select —</option>
                    <option v-for="col in availableColumns" :key="col" :value="col">{{ col }}</option>
                  </select>
                  <input v-else v-model="row.targetColumn" type="text" placeholder="column_name" class="input input--mono input--sm" />
                </td>
                <td class="td-actions">
                  <button
                    v-if="!row.included"
                    type="button"
                    class="btn btn--default btn--xs"
                    @click="row.included = true"
                  >Include</button>
                  <button
                    v-else
                    type="button"
                    class="btn btn--default btn--xs"
                    @click="row.included = false"
                  >Exclude</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

      </div>
    </section>

    <!-- ── VALIDATION ── -->
    <section v-if="mappingValidation" class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Validation</h2>
      </div>
      <div class="panel-body">
        <div v-if="mappingValidation.errors?.length" class="alert alert--error">{{ mappingValidation.errors.join(' · ') }}</div>
        <div v-else class="alert alert--success">No mapping errors.</div>
        <div v-if="mappingValidation.warnings?.length" class="alert alert--warn">{{ mappingValidation.warnings.join(' · ') }}</div>
      </div>
    </section>

    <!-- ── RESULT ── -->
    <section v-if="runResult" class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Import Result</h2>
      </div>
      <div class="panel-body">
        <div class="alert alert--success">{{ runResult.message }}</div>
        <pre v-if="runResult.data" class="code-block">{{ JSON.stringify(runResult.data, null, 2) }}</pre>
      </div>
    </section>

    <!-- ── BOTTOM ACTIONS ── -->
    <section v-if="previewData" class="panel">
      <div class="panel-body">
        <div class="form-row form-row--actions">
          <button
            type="button"
            class="btn btn--danger"
            :disabled="loadingTruncate || !effectiveTable"
            @click="truncateCurrentTable"
          >
            <span v-if="loadingTruncate" class="spinner spinner--white"></span>
            {{ loadingTruncate ? 'Truncating…' : 'Truncate Target Table' }}
          </button>
          <button type="button" class="btn btn--default" :disabled="loadingPreview" @click="validateMappings">
            Validate Mapping
          </button>
          <span v-if="validationSuccessMessage" class="validate-success-inline">
            <span class="validate-success-dot"></span>
            {{ validationSuccessMessage }}
          </span>
          <button type="button" class="btn btn--success" :disabled="loadingRun || !Object.keys(selectedMap).length" @click="runImportNow">
            <span v-if="loadingRun" class="spinner spinner--white"></span>
            {{ loadingRun ? 'Importing…' : 'Run Import' }}
          </button>
        </div>
        <div class="hint-danger">
          Hint: Truncate removes all rows from the selected target table before import.
        </div>
      </div>
    </section>

  </main>
</template>

<style scoped>
/* ── Reset & Base ── */
:global(*) { box-sizing: border-box; }

:global(body) {
  margin: 0;
  font-family: 'Inter', 'Segoe UI', sans-serif;
  font-size: 14px;
  background:
    radial-gradient(1200px 500px at 20% -20%, rgba(84, 160, 255, 0.10), transparent 60%),
    radial-gradient(1200px 500px at 110% -30%, rgba(16, 185, 129, 0.08), transparent 60%),
    #eef2f7;
  color: #142033;
  overflow-x: hidden;
}

/* ── Page ── */
.page {
  max-width: 1240px;
  margin: 0 auto;
  padding: 22px 18px 52px;
  display: grid;
  gap: 14px;
}

/* ── Panel ── */
.panel {
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid #d9e2ee;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 8px 26px rgba(18, 34, 56, 0.08);
  backdrop-filter: blur(2px);
}

.panel-header {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 13px 16px;
  border-bottom: 1px solid #e4ebf3;
  background: linear-gradient(180deg, #fbfcfe 0%, #f6f9fc 100%);
  flex-wrap: wrap;
}

.panel-header--between {
  justify-content: space-between;
}

.panel-title {
  margin: 0;
  font-size: 13px;
  font-weight: 800;
  color: #13233b;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

h1.panel-title { font-size: 15px; }

.panel-sub {
  font-size: 12px;
  color: #7a8899;
}

.panel-sub code {
  font-family: 'SF Mono', 'Fira Code', monospace;
  font-size: 11px;
  color: #3a6ea8;
  background: #eef3fb;
  padding: 1px 4px;
  border-radius: 3px;
}

.panel-body {
  padding: 15px 16px;
  display: grid;
  gap: 13px;
}

.panel-notice {
  padding: 8px 16px;
  font-size: 12px;
  color: #2d5e96;
  background: #edf4ff;
  border-bottom: 1px solid #dde7f5;
}

.panel-notice--muted { color: #6f8096; background: #f7f9fb; }

/* ── Meta row ── */
.meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
}

.meta-item { color: #7a8899; }
.meta-item strong { color: #1a2233; font-weight: 600; }
.meta-sep { color: #c4cad4; }
.meta-ok {
  color: #0f7a3d !important;
  background: #e9f9ef;
  border: 1px solid #b7e6c6;
  padding: 1px 8px;
  border-radius: 999px;
}
.meta-warn {
  color: #9a5a08 !important;
  background: #fff6e7;
  border: 1px solid #f2d7a8;
  padding: 1px 8px;
  border-radius: 999px;
}

/* ── Form ── */
.form-row {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.form-row--actions { padding-top: 2px; }

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.field--grow { flex: 1; min-width: 160px; }
.field--auto { flex-shrink: 0; }
.field--xs { width: 80px; flex-shrink: 0; }

.field-label {
  font-size: 11px;
  font-weight: 600;
  color: #5a6a7e;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

/* ── Input ── */
.input {
  font-family: inherit;
  font-size: 13px;
  color: #1a2233;
  background: #fff;
  border: 1px solid #c7d3e3;
  border-radius: 8px;
  padding: 7px 10px;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
  width: 100%;
  height: 34px;
}

.input:focus {
  border-color: #3c78bc;
  box-shadow: 0 0 0 3px rgba(60,120,188,0.14);
}

.input--mono { font-family: 'SF Mono', 'Fira Code', monospace; font-size: 12px; }
.input--sm { height: 30px; padding: 4px 8px; font-size: 12px; }
.input--select {
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%235a6a7e'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 9px center;
  padding-right: 26px;
  cursor: pointer;
}

/* ── File input ── */
.file-wrap { position: relative; }
.file-hidden { position: absolute; inset: 0; opacity: 0; cursor: pointer; z-index: 2; width: 100%; }

.file-label {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: #fff;
  border: 1px dashed #b9c8de;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  color: #6f8096;
  transition: border-color 0.15s, color 0.15s;
  height: 34px;
  overflow: hidden;
}

.file-label:hover { border-color: #3a6ea8; color: #1a2233; }
.file-icon { width: 15px; height: 15px; flex-shrink: 0; color: #9aaabb; }

/* ── Checkbox ── */
.checkbox-row {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: #3a4a5e;
  cursor: pointer;
  height: 34px;
  white-space: nowrap;
}

.checkbox {
  width: 15px;
  height: 15px;
  accent-color: #3a6ea8;
  cursor: pointer;
  flex-shrink: 0;
}

/* ── Buttons ── */
.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
  flex-shrink: 0;
}

.btn--sm {
  height: 30px;
  padding: 0 10px;
  font-size: 12px;
}

.btn--xs {
  height: 26px;
  padding: 0 8px;
  font-size: 11px;
}

.btn:disabled { opacity: 0.45; cursor: not-allowed; }

.btn--default {
  background: #fff;
  border-color: #c7d3e3;
  color: #334a67;
}
.btn--default:not(:disabled):hover { border-color: #9eb1cb; background: #f4f8fd; }

.btn--primary {
  background: linear-gradient(180deg, #3f7ec3 0%, #326aa8 100%);
  border-color: #326aa8;
  color: #fff;
}
.btn--primary:not(:disabled):hover { background: #2f67a5; border-color: #2f67a5; }

.btn--success {
  background: linear-gradient(180deg, #1b8a46 0%, #166d38 100%);
  border-color: #166d38;
  color: #fff;
}
.btn--success:not(:disabled):hover { background: #156030; border-color: #156030; }

.btn--danger {
  background: linear-gradient(180deg, #c03528 0%, #a4281e 100%);
  border-color: #a4281e;
  color: #fff;
}
.btn--danger:not(:disabled):hover { background: #912018; border-color: #912018; }

/* ── Spinner ── */
.spinner {
  width: 12px; height: 12px;
  border: 2px solid rgba(0,0,0,0.12);
  border-top-color: #3a6ea8;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  flex-shrink: 0;
}
.spinner--white { border-color: rgba(255,255,255,0.3); border-top-color: #fff; }
@keyframes spin { to { transform: rotate(360deg); } }

/* ── Alerts ── */
.alert {
  padding: 9px 12px;
  border-radius: 6px;
  font-size: 13px;
  line-height: 1.5;
  border: 1px solid transparent;
}
.alert--error { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
.alert--success { background: #f0fdf4; border-color: #86efac; color: #166534; }
.alert--warn { background: #fffbeb; border-color: #fcd34d; color: #92400e; }

.hint-danger {
  margin-top: 4px;
  font-size: 12px;
  color: #92400e;
}

.validate-success-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: #0f6b33;
  background: #e9f9ef;
  border: 1px solid #bde8cc;
}

.validate-success-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #11a34a;
  box-shadow: 0 0 0 3px rgba(17, 163, 74, 0.16);
}

/* ── Excel Preview ── */
/* No full-bleed — sits inside the panel, scrolls horizontally + vertically */
.excel-scroll {
  overflow: auto;
  max-height: 64vh;
  width: 100%;
  border-top: 1px solid #e4ebf3;
  background: #f8fbff;
}

.excel-table {
  border-collapse: collapse;
  width: max-content;
  table-layout: fixed;
  font-family: 'SF Mono', 'Fira Code', Consolas, monospace;
  font-size: 12px;
}

.col-idx { width: 44px; }
.col-data { width: 112px; }

.excel-th {
  padding: 6px 8px;
  border-right: 1px solid #dbe4f1;
  border-bottom: 1px solid #cbd6e7;
  font-size: 11px;
  font-weight: 700;
  text-align: center;
  white-space: nowrap;
  position: sticky;
  top: 0;
  z-index: 2;
}

.excel-th--corner {
  background: #dde4ee;
  color: #7a8899;
  position: sticky;
  top: 0;
  left: 0;
  z-index: 3;
}

.excel-th--col {
  background: #e6edf7;
  color: #415572;
}

.excel-td {
  padding: 4px 8px;
  border-right: 1px solid #e6edf7;
  border-bottom: 1px solid #e6edf7;
  vertical-align: top;
  color: #1a2233;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.35;
}

.excel-td--idx {
  background: #f0f2f6;
  text-align: center;
  padding: 3px 5px;
  position: sticky;
  left: 0;
  z-index: 1;
  border-right: 1px solid #c8d0dc !important;
}

.excel-td--cell {
  background: #fff;
  min-width: 112px;
  max-width: 112px;
}

.row-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 20px;
  padding: 0 5px;
  background: #eef1f6;
  border: 1px solid #dde3ec;
  border-radius: 6px;
  font-family: 'SF Mono', 'Fira Code', monospace;
  font-size: 11px;
  font-weight: 600;
  color: #5a6a7e;
  cursor: pointer;
  transition: all 0.12s;
}
.row-btn:hover { background: #dde7f5; border-color: #3a6ea8; color: #3a6ea8; }

.excel-row--selected .excel-td--idx { background: #ddeaf8 !important; }
.excel-row--selected .row-btn { background: #3a6ea8; border-color: #3a6ea8; color: #fff; }

/* ── Data Table (mapping) ── */
.table-scroll {
  border: 1px solid #dde6f2;
  border-radius: 10px;
  overflow: auto;
  background: #fff;
}

.mapping-actions {
  display: flex;
  gap: 8px;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th {
  background: #fafbfc;
  color: #5a6a7e;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 8px 12px;
  border-bottom: 1px solid #dde3ec;
  text-align: left;
  white-space: nowrap;
}

.data-table td {
  padding: 8px 12px;
  border-bottom: 1px solid #eaedf2;
  color: #1a2233;
  vertical-align: middle;
}

.data-table tr:last-child td { border-bottom: none; }
.data-table tbody tr:hover td { background: #f7f9fc; }
.tr--muted td { opacity: 0.4; }

.th-use { width: 52px; }
.th-actions { width: 96px; }
.td-center { text-align: center; }
.td-actions { text-align: center; }

.source-name {
  display: block;
  font-family: 'SF Mono', 'Fira Code', monospace;
  font-size: 12px;
  font-weight: 600;
  color: #1a2233;
}

.source-sub {
  display: block;
  font-size: 11px;
  color: #9aaabb;
  margin-top: 2px;
}

/* ── Code Block ── */
.code-block {
  margin: 0;
  padding: 12px 14px;
  background: #1e2535;
  color: #a8c4e0;
  font-family: 'SF Mono', 'Fira Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  overflow: auto;
  max-height: 300px;
  border-top: 1px solid #dde3ec;
}

/* ── Responsive ── */
@media (max-width: 720px) {
  .form-row { flex-direction: column; }
  .field--xs, .field--auto { width: 100%; }
  .meta-row { font-size: 11px; }
}
</style>

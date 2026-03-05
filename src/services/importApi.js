function parseJsonSafe(text) {
  if (!text) return null

  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function normalizeBaseUrl(baseUrl) {
  const normalized = String(baseUrl || '').trim()
  return normalized.endsWith('/') ? normalized.slice(0, -1) : normalized
}

function buildUrl(path, baseUrl = '') {
  const base = normalizeBaseUrl(baseUrl)
  return `${base}${path}`
}

async function request(path, options = {}, baseUrl = '') {
  const response = await fetch(buildUrl(path, baseUrl), options)
  const text = await response.text()
  const payload = parseJsonSafe(text)

  if (!response.ok) {
    const message = payload?.message || `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return payload
}

function appendObjectFields(formData, key, value) {
  if (!value || typeof value !== 'object') return

  Object.entries(value).forEach(([nestedKey, nestedValue]) => {
    if (nestedValue === undefined || nestedValue === null || String(nestedValue).trim() === '') return
    formData.append(`${key}[${nestedKey}]`, String(nestedValue))
  })
}

export async function fetchImportTemplate(baseUrl = '', table = '') {
  const tableQuery = String(table || '').trim()
  const path = tableQuery
    ? `/imports/template?table=${encodeURIComponent(tableQuery)}`
    : '/imports/template'

  return request(path, { method: 'GET' }, baseUrl)
}

export async function previewImport({ file, table, columnMap = {}, headerRow = null, sampleRows = 10, sheetIndex = 0, baseUrl = '' }) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('table', table)
  formData.append('sample_rows', String(sampleRows))
  formData.append('sheet_index', String(sheetIndex))

  if (headerRow) {
    formData.append('header_row', String(headerRow))
  }

  appendObjectFields(formData, 'column_map', columnMap)

  return request('/imports/preview', {
    method: 'POST',
    body: formData,
  }, baseUrl)
}

export async function runImport({ file, table, columnMap, headerRow = null, sheetIndex = 0, mode = '', uniqueBy = [], baseUrl = '' }) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('table', table)
  formData.append('sheet_index', String(sheetIndex))

  appendObjectFields(formData, 'column_map', columnMap)

  if (headerRow) {
    formData.append('header_row', String(headerRow))
  }

  if (mode) {
    formData.append('mode', mode)
  }

  ;(uniqueBy || []).forEach((value, idx) => {
    if (value === undefined || value === null || String(value).trim() === '') return
    formData.append(`unique_by[${idx}]`, String(value))
  })

  return request('/imports/run', {
    method: 'POST',
    body: formData,
  }, baseUrl)
}

export async function truncateTargetTable({ table, baseUrl = '' }) {
  return request('/api/imports/truncate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ table }),
  }, baseUrl)
}

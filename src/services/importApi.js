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

function appendArrayFields(formData, key, values = []) {
  ;(values || []).forEach((value, idx) => {
    if (value === undefined || value === null || String(value).trim() === '') return
    formData.append(`${key}[${idx}]`, String(value))
  })
}

export async function fetchImportTemplate({ baseUrl = '', table = '', connection = '' } = {}) {
  const params = new URLSearchParams()
  const tableQuery = String(table || '').trim()
  const connectionQuery = String(connection || '').trim()

  if (tableQuery) params.append('table', tableQuery)
  if (connectionQuery) params.append('connection', connectionQuery)

  const query = params.toString()
  const path = query ? `/imports/template?${query}` : '/imports/template'

  return request(path, { method: 'GET' }, baseUrl)
}

export async function fetchDatabases({ baseUrl = '', connection = '', table = '' } = {}) {
  const params = new URLSearchParams()
  const connectionQuery = String(connection || '').trim()
  const tableQuery = String(table || '').trim()

  if (connectionQuery) params.append('connection', connectionQuery)
  if (tableQuery) params.append('table', tableQuery)

  const query = params.toString()
  const path = query ? `/imports/databases?${query}` : '/imports/databases'

  return request(path, { method: 'GET' }, baseUrl)
}

export async function fetchTableRecords({ baseUrl = '', table, connection = '', page = 1, perPage = 25 } = {}) {
  const tableQuery = String(table || '').trim()
  if (!tableQuery) {
    throw new Error('table is required')
  }

  const params = new URLSearchParams()
  params.append('table', tableQuery)
  if (String(connection || '').trim()) {
    params.append('connection', String(connection).trim())
  }
  params.append('page', String(Math.max(1, Number(page || 1))))
  params.append('per_page', String(Math.max(1, Number(perPage || 25))))

  return request(`/imports/records?${params.toString()}`, { method: 'GET' }, baseUrl)
}

export async function previewImport({
  file,
  table,
  connection = '',
  columnMap = {},
  staticValues = {},
  headerRow = null,
  sampleRows = 10,
  sheetIndex = 0,
  baseUrl = '',
}) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('table', table)
  formData.append('sample_rows', String(sampleRows))
  formData.append('sheet_index', String(sheetIndex))
  if (String(connection || '').trim()) {
    formData.append('connection', String(connection).trim())
  }

  if (headerRow) {
    formData.append('header_row', String(headerRow))
  }

  appendObjectFields(formData, 'column_map', columnMap)
  appendObjectFields(formData, 'static_values', staticValues)

  return request('/imports/preview', {
    method: 'POST',
    body: formData,
  }, baseUrl)
}

export async function runImport({
  file,
  table,
  connection = '',
  columnMap,
  staticValues = {},
  headerRow = null,
  sheetIndex = 0,
  mode = '',
  uniqueBy = [],
  baseUrl = '',
}) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('table', table)
  formData.append('sheet_index', String(sheetIndex))
  if (String(connection || '').trim()) {
    formData.append('connection', String(connection).trim())
  }

  appendObjectFields(formData, 'column_map', columnMap)
  appendObjectFields(formData, 'static_values', staticValues)

  if (headerRow) {
    formData.append('header_row', String(headerRow))
  }

  if (mode) {
    formData.append('mode', mode)
  }

  appendArrayFields(formData, 'unique_by', uniqueBy)

  return request('/imports/run', {
    method: 'POST',
    body: formData,
  }, baseUrl)
}

export async function runMultiImport({ file, connection = '', imports = [], baseUrl = '' }) {
  const formData = new FormData()
  formData.append('file', file)
  if (String(connection || '').trim()) {
    formData.append('connection', String(connection).trim())
  }

  ;(imports || []).forEach((item, index) => {
    if (!item || typeof item !== 'object') return
    const table = String(item.table || '').trim()
    if (!table) return

    formData.append(`imports[${index}][table]`, table)

    const itemConnection = String(item.connection || '').trim()
    if (itemConnection) {
      formData.append(`imports[${index}][connection]`, itemConnection)
    }

    const mode = String(item.mode || '').trim()
    if (mode) {
      formData.append(`imports[${index}][mode]`, mode)
    }

    if (item.headerRow) {
      formData.append(`imports[${index}][header_row]`, String(item.headerRow))
    }

    formData.append(`imports[${index}][sheet_index]`, String(Number(item.sheetIndex || 0)))
    appendObjectFields(formData, `imports[${index}][column_map]`, item.columnMap || {})
    appendObjectFields(formData, `imports[${index}][static_values]`, item.staticValues || {})
    appendArrayFields(formData, `imports[${index}][unique_by]`, item.uniqueBy || [])
  })

  return request('/imports/run-multi', {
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

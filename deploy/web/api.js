// Thin fetch wrapper. Errors carry the HTTP status and any JSON body, so callers can show
// structured problems (for example the path-addressed errors of a rejected curriculum upload).
let onUnauthorized = () => {}
export const setUnauthorizedHandler = fn => { onUnauthorized = fn }

export async function api(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }
  const res = await fetch(path, options)
  if (res.status === 401) onUnauthorized()
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!res.ok) {
    const error = new Error(data?.errors?.[0] || text.trim() || 'Request failed')
    error.status = res.status
    error.data = data
    throw error
  }
  return data
}

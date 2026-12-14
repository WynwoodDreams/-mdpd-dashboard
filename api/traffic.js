import { normalize } from '../src/traffic.js'

const source = 'https://traffic.mdpd.com/api/'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('CDN-Cache-Control', 'no-store')
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })
  try {
    const response = await fetch(source, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    })
    if (!response.ok) throw Error('County HTTP ' + response.status)
    const rows = await response.json()
    const checked = Date.now()
    const reports = normalize(rows, checked)
    res.setHeader('X-Checked-At', new Date(checked).toISOString())
    res.setHeader('X-Excluded-Reports', String(rows.length - reports.length))
    return res.status(200).json(reports)
  } catch (error) {
    console.warn('County traffic feed:', error.message)
    return res.status(502).json({ error: 'Current Miami-Dade reports could not be verified.' })
  }
}

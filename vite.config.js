import { defineConfig } from 'vite'
import traffic from './api/traffic.js'

function api(server) {
  server.middlewares.use('/api/traffic', (req, res) => {
    res.status = (code) => {
      res.statusCode = code
      return res
    }
    res.json = (value) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(value))
    }
    return traffic(req, res)
  })
}

export default defineConfig({
  plugins: [{ name: 'local-traffic', configureServer: api, configurePreviewServer: api }],
})

import { execSync } from 'node:child_process'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function resolveBuildId(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) {
    return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)
  }
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return 'local'
  }
}

function injectBuildIdMeta(buildId: string): Plugin {
  return {
    name: 'inject-build-id',
    transformIndexHtml(html) {
      return html.replace('</head>', `    <meta name="daros-build" content="${buildId}" />\n  </head>`)
    },
  }
}

const buildId = resolveBuildId()

export default defineConfig({
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [react(), injectBuildIdMeta(buildId)],
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/backend/.next/**'],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
})

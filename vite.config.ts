import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const repository = process.env.GITHUB_REPOSITORY?.split('/')[1]
const base = process.env.GITHUB_ACTIONS && repository && !repository.endsWith('.github.io') ? `/${repository}/` : '/'

export default defineConfig({ base, plugins: [react()], server: { proxy: { '/api': 'http://127.0.0.1:3001' } } })

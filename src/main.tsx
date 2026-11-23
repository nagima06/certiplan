import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import App from './App'
import { ToastProvider } from './components/ui/Toast'
import { registerServiceWorker } from './lib/push'
import { AppStoreProvider } from './store/AppStore'
import './index.css'

// 미리보기(Artifact) 빌드는 경로 기반 라우팅을 쓸 수 없는 iframe 에서 실행되므로 MemoryRouter 사용
const Router = import.meta.env.VITE_ROUTER === 'memory' ? MemoryRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <ToastProvider>
        <AppStoreProvider>
          <App />
        </AppStoreProvider>
      </ToastProvider>
    </Router>
  </StrictMode>,
)

if (!import.meta.env.VITE_DISABLE_SW) void registerServiceWorker()

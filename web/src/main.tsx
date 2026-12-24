import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import App from './App'
import './index.css'
import { AuthProvider } from './lib/auth'
import { isApp, startApp } from './lib/app'
import { restoreBrand } from './lib/brand'
import { I18nProvider } from './lib/i18n'
import { ToastProvider } from './lib/toast'

const Owner = lazy(() => import('./pages/Owner'))
/** The owner's panel stands apart: it has its own sign-in and never loads a school. */
const isOwner = /^\/owner\/?$/.test(location.pathname)
if (!isOwner) restoreBrand()
if (isApp) void startApp()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <ToastProvider>
          {isOwner ? (
            <Suspense fallback={null}><Owner /></Suspense>
          ) : (
            <AuthProvider>
              <App />
            </AuthProvider>
          )}
        </ToastProvider>
      </I18nProvider>
    </BrowserRouter>
  </StrictMode>,
)

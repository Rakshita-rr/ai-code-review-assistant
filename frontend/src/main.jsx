import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-slate-800">
          <div className="max-w-lg rounded-2xl border border-red-200 bg-white p-7 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">
              Something went wrong
            </h1>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              {this.state.error.message || 'An unexpected error occurred.'}
            </p>
            <p className="mt-3 text-xs text-slate-400">
              On Vercel, check that VITE_SUPABASE_URL,
              VITE_SUPABASE_PUBLISHABLE_KEY and VITE_API_URL are set and
              redeploy.
            </p>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

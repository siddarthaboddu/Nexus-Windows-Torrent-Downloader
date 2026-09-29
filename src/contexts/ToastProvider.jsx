import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { ToastContext } from './ToastContext'

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const nextId = useRef(0)

  const notify = useCallback((message, type = 'success') => {
    if (!message) return
    setToast({ id: ++nextId.current, message, type })
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const timeout = setTimeout(() => setToast(null), toast.type === 'error' ? 5500 : 3500)
    return () => clearTimeout(timeout)
  }, [toast])

  const Icon = toast?.type === 'error'
    ? AlertTriangle
    : toast?.type === 'info'
      ? Info
      : CheckCircle2

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {toast && (
        <div className="fixed top-5 right-5 z-[100] w-[min(24rem,calc(100vw-2.5rem))] animate-in slide-in-from-top-2 fade-in duration-200">
          <div
            role={toast.type === 'error' ? 'alert' : 'status'}
            aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
            className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-2xl backdrop-blur-xl ${toast.type === 'error'
              ? 'border-rose-500/30 bg-rose-950/90 text-rose-100'
              : toast.type === 'info'
                ? 'border-primary/30 bg-card/95 text-foreground'
                : 'border-emerald-500/30 bg-emerald-950/90 text-emerald-100'
              }`}
          >
            <Icon size={18} className="mt-0.5 shrink-0" />
            <p className="min-w-0 flex-1 break-words text-sm font-medium">{toast.message}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { AppAlertContext, type ConfirmOptions } from './AppAlertContext'

interface AlertRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void
}

export function AppAlertProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<AlertRequest | null>(null)
  const requestRef = useRef<AlertRequest | null>(null)

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    requestRef.current?.resolve(false)
    const next = { ...options, resolve }
    requestRef.current = next
    setRequest(next)
  }), [])

  const respond = useCallback((confirmed: boolean) => {
    requestRef.current?.resolve(confirmed)
    requestRef.current = null
    setRequest(null)
  }, [])

  useEffect(() => () => {
    requestRef.current?.resolve(false)
  }, [])

  return (
    <AppAlertContext.Provider value={{ confirm }}>
      {children}
      {request && <AppAlert request={request} onRespond={respond} />}
    </AppAlertContext.Provider>
  )
}

function AppAlert({
  request,
  onRespond,
}: {
  request: AlertRequest
  onRespond: (confirmed: boolean) => void
}) {
  const titleId = useId()
  const messageId = useId()
  const confirmButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    confirmButtonRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onRespond(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onRespond])

  return (
    <div
      className="app-alert-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onRespond(false)
      }}
    >
      <section
        className="app-alert"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
      >
        <div className={`app-alert-icon ${request.destructive ? 'destructive' : request.success ? 'success' : ''}`}>
          {request.success ? <CircleCheck size={23} /> : <TriangleAlert size={23} />}
        </div>
        <h2 id={titleId}>{request.title}</h2>
        <p id={messageId}>{request.message}</p>
        <div className="app-alert-actions">
          {request.cancelLabel !== null && (
            <button type="button" className="secondary-button" onClick={() => onRespond(false)}>
              {request.cancelLabel ?? 'Cancel'}
            </button>
          )}
          <button
            ref={confirmButtonRef}
            type="button"
            className={`primary-button ${request.destructive ? 'danger' : ''}`}
            onClick={() => onRespond(true)}
          >
            {request.confirmLabel ?? 'Continue'}
          </button>
        </div>
      </section>
    </div>
  )
}

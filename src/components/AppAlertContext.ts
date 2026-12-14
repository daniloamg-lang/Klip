import { createContext, useContext } from 'react'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string | null
  destructive?: boolean
  success?: boolean
}

export interface AppAlertContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>
}

export const AppAlertContext = createContext<AppAlertContextValue | null>(null)

export function useAppAlert() {
  const context = useContext(AppAlertContext)
  if (!context) throw new Error('useAppAlert must be used within AppAlertProvider.')
  return context
}

import { useEffect, useRef } from 'react'
import { useAppAlert } from '../components/AppAlertContext'

type BackAction = () => boolean | Promise<boolean>

interface BackNavigationOptions {
  onBack: BackAction
  exitMessage?: string
}

const guardKey = 'klipBackGuard'

function pushGuard() {
  window.history.pushState(
    { ...(window.history.state ?? {}), [guardKey]: true },
    '',
  )
}

export function useAppBackNavigation({
  onBack,
  exitMessage = 'Exit Klip?',
}: BackNavigationOptions) {
  const onBackRef = useRef(onBack)
  const handlingPopState = useRef(false)
  const { confirm } = useAppAlert()

  useEffect(() => {
    onBackRef.current = onBack
  }, [onBack])

  useEffect(() => {
    if (!window.history.state?.[guardKey]) pushGuard()

    const handlePopState = async () => {
      if (handlingPopState.current) return
      handlingPopState.current = true

      if (await onBackRef.current()) {
        pushGuard()
        handlingPopState.current = false
        return
      }

      const shouldExit = await confirm({
        title: 'Exit Klip?',
        message: exitMessage,
        confirmLabel: 'Exit',
        cancelLabel: 'Stay',
      })
      if (shouldExit) {
        window.history.back()
      } else {
        pushGuard()
      }
      handlingPopState.current = false
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [confirm, exitMessage])
}

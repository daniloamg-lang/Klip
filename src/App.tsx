import { useState } from 'react'
import { VaultScreen, type CloudVault } from './components/VaultScreen'
import { WorkspaceApp } from './components/WorkspaceApp'
import { AppAlertProvider } from './components/AppAlert'
import type { Workspace } from './lib/types'
import './App.css'

function App() {
  const [vault, setVault] = useState<{
    workspace: Workspace
    key: CryptoKey
    generation: number
    cloud?: CloudVault
  } | null>(null)

  return (
    <AppAlertProvider>
      {!vault ? (
        <VaultScreen onUnlocked={(workspace, key, cloud) => setVault({ workspace, key, cloud, generation: 0 })} />
      ) : (
        <WorkspaceApp
          initialWorkspace={vault.workspace}
          cryptoKey={vault.key}
          cloudVault={vault.cloud}
          onLock={() => setVault(null)}
          key={vault.generation}
        />
      )}
    </AppAlertProvider>
  )
}

export default App

import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Cloud, Eye, EyeOff, Fingerprint, KeyRound, LockKeyhole, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Brand } from './Brand'
import { useAppAlert } from './AppAlertContext'
import { fetchCloudWorkspace, replaceCloudWorkspace, saveCloudWorkspace } from '../lib/cloud-sync'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAppBackNavigation } from '../lib/app-back-navigation'
import type { CloudSnapshot, RecoveryBundle, Workspace } from '../lib/types'
import {
  attachRecoveryToVault,
  createRecovery,
  createVault,
  openVaultWithKey,
  openCloudWorkspace,
  openCloudWorkspaceWithRecovery,
  recoverKey,
  replaceVault,
  sealWorkspace,
  unlockVault,
  vaultExists,
  vaultRecovery,
  vaultSalt,
} from '../lib/vault'

const productionUrl = 'https://daniloamg-lang.github.io/Klip/'

export interface CloudVault {
  userId: string
  revision: number
  salt: string
  recovery?: RecoveryBundle
}

interface VaultScreenProps {
  onUnlocked: (workspace: Workspace, key: CryptoKey, cloud?: CloudVault) => void
}

type Stage =
  | 'loading'
  | 'sign-in'
  | 'forgot-password'
  | 'reset-sent'
  | 'reset-password'
  | 'mfa-recovery'
  | 'mfa-enroll'
  | 'mfa-challenge'
  | 'passphrase'
  | 'recovery'
  | 'replace'
  | 'show-recovery'

export function VaultScreen({ onUnlocked }: VaultScreenProps) {
  const { confirm } = useAppAlert()
  const [stage, setStage] = useState<Stage>('loading')
  const [session, setSession] = useState<Session | null>(null)
  const [factorId, setFactorId] = useState<string | null>(null)
  const [pendingFactor, setPendingFactor] = useState<{ id: string; qrCode: string; secret: string } | null>(null)
  const [remote, setRemote] = useState<CloudSnapshot | null>(null)
  const [localExists, setLocalExists] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [recoveryInput, setRecoveryInput] = useState('')
  const [resetConfirmation, setResetConfirmation] = useState('')
  const [visible, setVisible] = useState(false)
  const [newRecoveryKey, setNewRecoveryKey] = useState('')
  const [pendingUnlock, setPendingUnlock] = useState<{
    workspace: Workspace
    key: CryptoKey
    cloud?: CloudVault
  } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useAppBackNavigation({
    onBack: async () => {
      if (stage === 'recovery' || stage === 'replace') {
        setStage('passphrase')
        return true
      }
      if (stage === 'forgot-password' || stage === 'reset-sent') {
        setStage('sign-in')
        return true
      }
      if (stage === 'show-recovery') {
        const confirmed = await confirm({
          title: 'Leave recovery key screen?',
          message: 'Go back without confirming that you saved the recovery key?',
          confirmLabel: 'Go back',
          cancelLabel: 'Stay here',
        })
        if (!confirmed) {
          return true
        }
        setPendingUnlock(null)
        setStage('passphrase')
        return true
      }
      return false
    },
    exitMessage: 'Do you want to exit Klip?',
  })

  useEffect(() => {
    async function start() {
      try {
        const exists = await vaultExists()
        setLocalExists(exists)
        if (!isSupabaseConfigured || !supabase) {
          setStage('passphrase')
          return
        }
        const { data, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) throw sessionError
        if (data.session) {
          setSession(data.session)
          const recovery = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
          if (recovery) {
            await preparePasswordRecovery()
          } else {
            await inspectSession()
          }
        } else {
          setStage('sign-in')
        }
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not open local storage.')
        setStage(isSupabaseConfigured ? 'sign-in' : 'passphrase')
      }
    }
    void start()
  }, [])

  async function inspectSession() {
    if (!supabase) return
    const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (assuranceError) throw assuranceError
    if (assurance.currentLevel === 'aal2') {
      setRemote(await fetchCloudWorkspace(supabase))
      setStage('passphrase')
      return
    }

    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors()
    if (factorsError) throw factorsError
    const verified = factors.totp.find((factor) => factor.status === 'verified')
    if (verified) {
      setFactorId(verified.id)
      setStage('mfa-challenge')
      return
    }

    for (const factor of factors.totp) {
      const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id })
      if (removeError) throw removeError
    }
    const { data: enrollment, error: enrollmentError } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Klip',
    })
    if (enrollmentError) throw enrollmentError
    setPendingFactor({
      id: enrollment.id,
      qrCode: enrollment.totp.qr_code,
      secret: enrollment.totp.secret,
    })
    setStage('mfa-enroll')
  }

  async function preparePasswordRecovery() {
    if (!supabase) return
    const { data, error: factorsError } = await supabase.auth.mfa.listFactors()
    if (factorsError) throw factorsError
    const verified = data.totp.find((factor) => factor.status === 'verified')
    if (!verified) {
      await supabase.auth.signOut()
      setSession(null)
      setFactorId(null)
      setStage('sign-in')
      setError('This account has no verified authenticator. An administrator must recover the account before its password can be reset.')
      return
    }
    setFactorId(verified.id)
    setStage('mfa-recovery')
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError) throw signInError
      if (!data.session) throw new Error('No authenticated session was created.')
      setSession(data.session)
      await inspectSession()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign in.')
    } finally {
      setPassword('')
      setBusy(false)
    }
  }

  async function requestPasswordReset(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: productionUrl,
      })
      if (resetError) throw resetError
      setStage('reset-sent')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not send the recovery email.')
    } finally {
      setBusy(false)
    }
  }

  async function resetAccountPassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    if (password.length < 8 || password !== confirmation) {
      setError('Choose and confirm a new password of at least 8 characters.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (assuranceError) throw assuranceError
      if (assurance.currentLevel !== 'aal2') {
        await preparePasswordRecovery()
        return
      }
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
      setPassword('')
      setConfirmation('')
      await inspectSession()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the account password.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyTotp(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    try {
      const id = stage === 'mfa-enroll' ? pendingFactor?.id : factorId
      if (!id) throw new Error('No authentication factor is available.')
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: id })
      if (challengeError) throw challengeError
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: id,
        challengeId: challenge.id,
        code: code.replace(/\s/g, ''),
      })
      if (verifyError) throw verifyError
      if (stage === 'mfa-recovery') {
        setStage('reset-password')
      } else {
        await inspectSession()
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not verify the authentication code.')
    } finally {
      setBusy(false)
    }
  }

  async function unlock(event: FormEvent) {
    event.preventDefault()
    setError('')
    const creatingLocalVault = !remote && !localExists
    if (creatingLocalVault && passphrase !== confirmation) {
      setError('The passphrases do not match.')
      return
    }
    if (passphrase.length < 8) {
      setError('Use at least 8 characters. A longer memorable phrase is better.')
      return
    }
    setBusy(true)
    try {
      if (supabase && session && remote) {
        const opened = await openCloudWorkspace(
          session.user.id,
          passphrase,
          remote.key_salt,
          remote.payload,
        )
        let recovery = opened.recovery
        let revision = remote.revision
        let recoveryKey = ''
        if (!recovery) {
          const generated = await createRecovery(opened.key)
          recovery = generated.recovery
          recoveryKey = generated.recoveryKey
          const envelope = await sealWorkspace(
            opened.workspace,
            opened.key,
            session.user.id,
            recovery,
          )
          revision = await saveCloudWorkspace(
            supabase,
            envelope,
            remote.revision,
            remote.key_salt,
          )
        }
        await replaceVault(opened.workspace, opened.key, remote.key_salt, recovery)
        const cloud = {
          userId: session.user.id,
          revision,
          salt: remote.key_salt,
          recovery,
        }
        if (recoveryKey) {
          setNewRecoveryKey(recoveryKey)
          setPendingUnlock({ workspace: opened.workspace, key: opened.key, cloud })
          setStage('show-recovery')
        } else {
          onUnlocked(opened.workspace, opened.key, cloud)
        }
        return
      }

      const opened = localExists
        ? await unlockVault(passphrase)
        : await createVault(passphrase)
      let recovery = opened.recovery
      let recoveryKey = 'recoveryKey' in opened && typeof opened.recoveryKey === 'string'
        ? opened.recoveryKey
        : undefined
      if (!recovery) {
        const generated = await createRecovery(opened.key)
        recovery = generated.recovery
        recoveryKey = generated.recoveryKey
        await attachRecoveryToVault(recovery)
      }
      if (supabase && session) {
        const salt = await vaultSalt()
        const envelope = await sealWorkspace(
          opened.workspace,
          opened.key,
          session.user.id,
          recovery,
        )
        const revision = await saveCloudWorkspace(supabase, envelope, 0, salt)
        const cloud = { userId: session.user.id, revision, salt, recovery }
        if (recoveryKey) {
          setNewRecoveryKey(recoveryKey)
          setPendingUnlock({ workspace: opened.workspace, key: opened.key, cloud })
          setStage('show-recovery')
        } else {
          onUnlocked(opened.workspace, opened.key, cloud)
        }
      } else if (recoveryKey) {
        setNewRecoveryKey(recoveryKey)
        setPendingUnlock({ workspace: opened.workspace, key: opened.key })
        setStage('show-recovery')
      } else {
        onUnlocked(opened.workspace, opened.key)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not open the vault.')
    } finally {
      setBusy(false)
    }
  }

  async function unlockWithRecovery(event: FormEvent) {
        event.preventDefault()
        setBusy(true)
        setError('')
        try {
          let opened: { workspace: Workspace; key: CryptoKey; recovery: RecoveryBundle }
          let cloud: CloudVault | undefined
          if (supabase && session && remote) {
            const recovered = await openCloudWorkspaceWithRecovery(
              session.user.id,
              recoveryInput,
              remote.payload,
            )
            opened = recovered
            cloud = {
              userId: session.user.id,
              revision: remote.revision,
              salt: remote.key_salt,
              recovery: recovered.recovery,
            }
            await replaceVault(
              recovered.workspace,
              recovered.key,
              remote.key_salt,
              recovered.recovery,
            )
          } else {
            const recovery = await vaultRecovery()
            if (!recovery) throw new Error('This local vault does not have a recovery key.')
            const key = await recoverKey(recoveryInput, recovery)
            opened = {
              ...(await openVaultWithKey(key)),
              recovery,
            }
          }
          onUnlocked(opened.workspace, opened.key, cloud)
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Could not recover the vault.')
        } finally {
          setBusy(false)
        }
  }

  async function replaceCloudVault(event: FormEvent) {
        event.preventDefault()
        if (!supabase || !session) return
        if (resetConfirmation !== 'REPLACE') {
          setError('Type REPLACE exactly to confirm permanent deletion.')
          return
        }
        if (passphrase.length < 8 || passphrase !== confirmation) {
          setError('Choose and confirm a new passphrase of at least 8 characters.')
          return
        }
        setBusy(true)
        setError('')
        try {
          const created = await createVault(passphrase)
          if (!created.recovery || !created.recoveryKey) {
            throw new Error('Could not create a recovery key.')
          }
          const salt = await vaultSalt()
          const envelope = await sealWorkspace(
            created.workspace,
            created.key,
            session.user.id,
            created.recovery,
          )
          const revision = remote
            ? await replaceCloudWorkspace(
              supabase,
              envelope,
              remote.revision,
              salt,
            )
            : await saveCloudWorkspace(supabase, envelope, 0, salt)
          setRemote({
            user_id: session.user.id,
            revision,
            key_salt: salt,
            payload: envelope,
            updated_at: new Date().toISOString(),
          })
          setLocalExists(true)
          setNewRecoveryKey(created.recoveryKey)
          setPendingUnlock({
            workspace: created.workspace,
            key: created.key,
            cloud: {
              userId: session.user.id,
              revision,
              salt,
              recovery: created.recovery,
            },
          })
          setStage('show-recovery')
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Could not replace the cloud vault.')
        } finally {
          setBusy(false)
        }
  }

  if (stage === 'loading') {
    return (
      <main className="vault-page">
        <Brand />
        <div className="loading-ring" aria-label="Opening Klip" />
      </main>
    )
  }

  const passphraseTitle = remote || localExists ? 'Welcome back' : 'Create your vault'

  return (
    <main className="vault-page">
      <div className="vault-orbit" aria-hidden="true" />
      <section className="vault-card">
        <Brand />
        <div className="vault-icon">
          {stage === 'passphrase'
            ? remote || localExists ? <LockKeyhole size={28} /> : <ShieldCheck size={28} />
            : stage === 'show-recovery' ? <KeyRound size={28} />
            : stage === 'replace' ? <TriangleAlert size={28} />
            : stage.startsWith('mfa') ? <Fingerprint size={28} /> : <Cloud size={28} />}
        </div>
        <p className="eyebrow">
          {stage === 'passphrase' || stage === 'recovery'
            ? 'Private encrypted workspace'
            : stage === 'show-recovery'
              ? 'Save this before continuing'
              : stage === 'replace'
                ? 'Permanent vault replacement'
                : 'Secure account access'}
        </p>
        <h1>
          {stage === 'passphrase'
            ? passphraseTitle
            : stage === 'forgot-password' ? 'Reset your password'
            : stage === 'reset-sent' ? 'Check your email'
            : stage === 'reset-password' ? 'Choose a new password'
            : stage === 'recovery' ? 'Recover your vault'
            : stage === 'replace' ? 'Create a new vault'
            : stage === 'show-recovery' ? 'Your recovery key'
            : stage.startsWith('mfa') ? 'Verify your identity' : 'Sign in to Klip'}
        </h1>
        <p className="vault-copy">
          {stage === 'passphrase'
            ? remote
              ? 'Authenticate with your vault passphrase to open your synchronized notes.'
              : 'Enter your passphrase to decrypt this device’s vault and enable cloud sync.'
            : stage === 'forgot-password'
              ? 'We’ll send a recovery link for your Klip account to this email address.'
            : stage === 'reset-sent'
              ? `A recovery link was requested for ${email.trim()}. Open it from the same device and browser where you want to continue.`
            : stage === 'reset-password'
              ? 'Set a new password for your Klip account. Your encrypted vault passphrase is separate and will not change.'
            : stage === 'recovery'
              ? 'Enter the one-time recovery key saved in your password manager.'
            : stage === 'replace'
              ? remote
                ? 'This permanently overwrites the encrypted cloud copy. Existing notes cannot be recovered afterward.'
                : 'This permanently overwrites the encrypted vault on this device. Create the replacement only after trying your recovery key.'
            : stage === 'show-recovery'
              ? 'Store this key in a password manager now. Klip cannot show it again, and it can recover the vault without the passphrase.'
            : stage.startsWith('mfa')
              ? stage === 'mfa-enroll'
                ? 'Scan this code with your authenticator, then enter the temporary code.'
                : stage === 'mfa-recovery'
                  ? 'Verify your enrolled authenticator before changing your Klip account password.'
                  : 'Enter the six-digit code from your authenticator.'
              : 'Sign in with the email and password from Klip’s private Supabase account—not your Supabase dashboard credentials.'}
        </p>

        {stage === 'sign-in' && (
          <form onSubmit={signIn}>
            <label>Email<input autoFocus type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button className="primary-button vault-submit" disabled={busy}>{busy ? 'Signing in…' : 'Continue'}</button>
            <button type="button" className="vault-text-button" onClick={() => {
              setError('')
              setStage('forgot-password')
            }}>Forgot your password?</button>
          </form>
        )}

        {stage === 'forgot-password' && (
          <form onSubmit={requestPasswordReset}>
            <label>Email<input autoFocus type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <button className="primary-button vault-submit" disabled={busy}>{busy ? 'Sending…' : 'Send recovery link'}</button>
            <button type="button" className="vault-text-button" onClick={() => setStage('sign-in')}>Back to sign in</button>
          </form>
        )}

        {stage === 'reset-sent' && (
          <div className="vault-recovery-actions">
            <button type="button" onClick={() => setStage('forgot-password')}>Send another email</button>
            <button type="button" onClick={() => setStage('sign-in')}>Back to sign in</button>
          </div>
        )}

        {stage === 'reset-password' && (
          <form onSubmit={resetAccountPassword}>
            <label>New account password<input autoFocus type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
            <button className="primary-button vault-submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
          </form>
        )}

        {(stage === 'mfa-enroll' || stage === 'mfa-challenge' || stage === 'mfa-recovery') && (
          <>
            {pendingFactor?.qrCode && <img className="sync-qr" src={pendingFactor.qrCode} alt="Authenticator QR code" />}
            {pendingFactor?.secret && <details className="manual-secret"><summary>Cannot scan the code?</summary><code>{pendingFactor.secret}</code></details>}
            <form onSubmit={verifyTotp}>
              <label>Authentication code<input autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,8}" required value={code} onChange={(event) => setCode(event.target.value)} /></label>
              <button className="primary-button vault-submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify and unlock'}</button>
            </form>
          </>
        )}

        {stage === 'passphrase' && (
          <>
            <form onSubmit={unlock}>
              <label>
                Vault passphrase
                <span className="password-field">
                  <input
                    autoFocus
                    type={visible ? 'text' : 'password'}
                    autoComplete={remote || localExists ? 'current-password' : 'new-password'}
                    value={passphrase}
                    onChange={(event) => setPassphrase(event.target.value)}
                    placeholder="A memorable private phrase"
                  />
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setVisible((value) => !value)}
                    aria-label={visible ? 'Hide passphrase' : 'Show passphrase'}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>
              {!remote && !localExists && (
                <label>
                  Confirm passphrase
                  <input type={visible ? 'text' : 'password'} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Type it once more" />
                </label>
              )}
              <button className="primary-button vault-submit" disabled={busy}>
                {busy ? 'Opening…' : remote || localExists ? 'Unlock Klip' : 'Create vault'}
              </button>
            </form>
            {(remote || localExists) && (
              <div className="vault-recovery-actions">
                <button type="button" onClick={() => setStage('recovery')}>Use recovery key</button>
                <button type="button" onClick={() => setStage('replace')}>Create a new vault</button>
              </div>
            )}
          </>
        )}
        {stage === 'recovery' && (
          <form onSubmit={unlockWithRecovery}>
            <label>Recovery key<input autoFocus autoComplete="one-time-code" value={recoveryInput} onChange={(event) => setRecoveryInput(event.target.value)} required /></label>
            <button className="primary-button vault-submit" disabled={busy}>{busy ? 'Recovering…' : 'Recover vault'}</button>
            <button type="button" className="vault-text-button" onClick={() => setStage('passphrase')}>Back to passphrase</button>
          </form>
        )}
        {stage === 'replace' && (
          <form onSubmit={replaceCloudVault}>
            <div className="vault-warning">
              <TriangleAlert size={18} />
              {remote ? 'All current cloud notes will become unrecoverable.' : 'All notes in the current local vault will become unrecoverable.'}
            </div>
            <label>New vault passphrase<input autoFocus type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={passphrase} onChange={(event) => setPassphrase(event.target.value)} required /></label>
            <label>Confirm new passphrase<input type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>
            <label>Type REPLACE to confirm<input value={resetConfirmation} onChange={(event) => setResetConfirmation(event.target.value)} required /></label>
            <button className="primary-button vault-submit danger" disabled={busy}>{busy ? 'Creating…' : 'Permanently create new vault'}</button>
            <button type="button" className="vault-text-button" onClick={() => setStage('passphrase')}>Cancel</button>
          </form>
        )}
        {stage === 'show-recovery' && pendingUnlock && (
          <form onSubmit={(event) => {
            event.preventDefault()
            onUnlocked(pendingUnlock.workspace, pendingUnlock.key, pendingUnlock.cloud)
          }}>
            <label>
              Recovery key
              <textarea className="recovery-key" readOnly value={newRecoveryKey} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <p className="recovery-hint">Save it now in your password manager. After continuing, Klip will not display it again.</p>
            <button className="primary-button vault-submit">I saved the recovery key</button>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <p className="privacy-note">
          <ShieldCheck size={14} />
          AES-256-GCM encryption · {isSupabaseConfigured ? 'Authenticated cloud sync' : 'Local-only vault'}
        </p>
      </section>
    </main>
  )
}

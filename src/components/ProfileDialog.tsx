import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, ShieldCheck, UserRound, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface ProfileDialogProps {
  onClose: () => void
}

export function ProfileDialog({ onClose }: ProfileDialogProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getUser().then(({ data, error: userError }) => {
      if (userError) {
        setError(userError.message)
        return
      }
      setEmail(data.user?.email ?? '')
    })
  }, [])

  async function changePassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setError('')
    setSuccess('')
    if (password.length < 8 || password !== confirmation) {
      setError('Choose and confirm a new password of at least 8 characters.')
      return
    }

    setBusy(true)
    try {
      const { data, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (assuranceError) throw assuranceError
      if (data.currentLevel !== 'aal2') {
        throw new Error('Verify your authenticator by signing out and signing in again before changing your password.')
      }
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      setPassword('')
      setConfirmation('')
      setSuccess('Your account password was updated.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the account password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sync-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose()
    }}>
      <section className="sync-dialog profile-dialog" role="dialog" aria-modal="true" aria-label="Profile settings">
        <button className="icon-button sync-close" onClick={onClose} disabled={busy} aria-label="Close profile settings">
          <X size={18} />
        </button>
        <div className="sync-icon"><UserRound size={25} /></div>
        <p className="eyebrow">Profile settings</p>
        <h2>Your account</h2>
        <p>Manage the account used to synchronize your encrypted Klip vault.</p>

        <div className="profile-account">
          <span>Signed in as</span>
          <strong>{email || 'Loading account…'}</strong>
        </div>

        <form className="sync-form profile-password-form" onSubmit={changePassword}>
          <div className="profile-section-heading">
            <KeyRound size={16} />
            <span>
              <strong>Account password</strong>
              <small>This is separate from your encrypted vault passphrase.</small>
            </span>
          </div>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label>
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </label>
          <button className="primary-button vault-submit" disabled={busy || !email}>
            {busy ? 'Updating…' : 'Update password'}
          </button>
        </form>

        {error && <p className="form-error" role="alert">{error}</p>}
        {success && <p className="sync-success" role="status">{success}</p>}
        <p className="sync-note"><ShieldCheck size={13} /> Password changes require your verified authenticator session.</p>
      </section>
    </div>
  )
}

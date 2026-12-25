import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Loader2, Lock, X } from 'lucide-react';
import { useModalTransition } from '../lib/useModalTransition';

interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barClass: string;
  textClass: string;
}

function getPasswordStrength(pw: string): PasswordStrengthResult {
  if (!pw) {
    return { score: 0, label: '', barClass: '', textClass: '' };
  }
  let points = 0;
  if (pw.length >= 4) points += 1;
  if (pw.length >= 8) points += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) points += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) points += 1;

  if (points <= 1) {
    return {
      score: 1,
      label: 'Weak',
      barClass: 'bg-[#dc2626] dark:bg-[#f87171]',
      textClass: 'text-[#dc2626] dark:text-[#f87171]',
    };
  }
  if (points === 2) {
    return {
      score: 2,
      label: 'Fair',
      barClass: 'bg-[#d97706] dark:bg-[#fbbf24]',
      textClass: 'text-[#b45309] dark:text-[#fbbf24]',
    };
  }
  if (points === 3) {
    return {
      score: 3,
      label: 'Strong',
      barClass: 'bg-[#059669] dark:bg-[#34d399]',
      textClass: 'text-[#047857] dark:text-[#34d399]',
    };
  }
  return {
    score: 4,
    label: 'Very strong',
    barClass: 'bg-[#047857] dark:bg-[#10b981]',
    textClass: 'text-[#047857] dark:text-[#34d399]',
  };
}

export function PasswordStrengthBar({ password }: { password: string }) {
  if (!password) return null;
  const strength = getPasswordStrength(password);
  return (
    <div className="flex items-center gap-2 px-0.5 pt-1">
      <div className="flex flex-1 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`h-1 flex-1 rounded-full transition-colors ${
              step <= strength.score
                ? strength.barClass
                : 'bg-[#1a1a18]/[0.1] dark:bg-[#f2f0eb]/[0.12]'
            }`}
          />
        ))}
      </div>
      <span className={`text-[11px] font-medium ${strength.textClass}`}>
        {strength.label}
      </span>
    </div>
  );
}

interface ProtectPdfModalProps {
  open: boolean;
  fileName: string;
  isExporting: boolean;
  onConfirm: (password: string) => void;
  onCancel: () => void;
}

export function ProtectPdfModal({
  open,
  fileName,
  isExporting,
  onConfirm,
  onCancel,
}: ProtectPdfModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!mounted) {
      setPassword('');
      setConfirm('');
      setShowPassword(false);
      setError('');
      return;
    }
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExporting, mounted, onCancel, open]);

  if (!mounted) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter a password to lock this PDF.');
      return;
    }
    if (password.length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    onConfirm(password);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Password-protect exported PDF"
      className={`fixed inset-0 z-[85] flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExporting) onCancel();
      }}
    >
      <div
        className={`w-full max-w-sm rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-5 shadow-[0_24px_64px_rgba(26,26,24,0.22)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:shadow-[0_28px_72px_rgba(0,0,0,0.65)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6366f1] to-[#4338ca] text-white shadow-[0_6px_16px_rgba(79,70,229,0.3)]"
            >
              <Lock className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                Protect PDF Copy
              </h2>
              <p className="truncate text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
                {fileName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={isExporting}
            aria-label="Close"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] disabled:opacity-40 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mb-4 text-[12.5px] leading-relaxed text-[#5c5c56] dark:text-[#a3a199]">
          Encrypts your downloaded copy with AES-256 (including highlights, ink, shapes, notes, and signatures) completely offline on your device.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoFocus
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Set password (min. 4 chars)"
                aria-label="Set PDF password"
                className="h-10 w-full rounded-xl bg-[#1a1a18]/[0.06] pr-10 pl-3.5 text-[13px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:bg-[#1a1a18]/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:bg-[#f2f0eb]/[0.12] dark:focus-visible:ring-[#f2f0eb]/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-1 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <PasswordStrengthBar password={password} />
          </div>

          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              if (error) setError('');
            }}
            placeholder="Confirm password"
            aria-label="Confirm PDF password"
            className="h-10 w-full rounded-xl bg-[#1a1a18]/[0.06] px-3.5 text-[13px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:bg-[#1a1a18]/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:bg-[#f2f0eb]/[0.12] dark:focus-visible:ring-[#f2f0eb]/30"
          />

          {error ? (
            <p role="alert" className="px-1 text-[12px] font-medium text-[#b91c1c] dark:text-[#f87171]">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1.5">
            <button
              type="button"
              onClick={onCancel}
              disabled={isExporting}
              className="h-9 cursor-pointer rounded-xl bg-transparent px-3.5 text-[12.5px] font-medium text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.06] hover:text-[#1a1a18] disabled:opacity-40 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.08] dark:hover:text-[#f2f0eb]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isExporting}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50 dark:bg-[#f2f0eb] dark:text-[#141412]"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isExporting ? 'Encrypting…' : 'Encrypt & Download'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

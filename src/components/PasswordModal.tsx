import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { useModalTransition } from '../lib/useModalTransition';

interface PasswordModalProps {
  open: boolean;
  incorrect: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

export function PasswordModal({ open, incorrect, onSubmit, onCancel }: PasswordModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValue('');
      const frame = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [open, incorrect]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!mounted) return null;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!value) return;
    onSubmit(value);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-modal-title"
    >
      <form
        onSubmit={handleFormSubmit}
        className={`w-full max-w-[360px] rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-6 text-[#1a1a18] shadow-[0_28px_72px_rgba(26,26,24,0.22)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:text-[#f2f0eb] dark:shadow-[0_28px_80px_rgba(0,0,0,0.7)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1a1a18]/[0.07] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb]">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="password-modal-title" className="font-display text-[17px] font-bold tracking-[-0.01em] text-[#1a1a18] dark:text-[#f2f0eb]">
            Password required
          </h2>
        </div>

        <p
          className={`mt-3 text-[13px] leading-relaxed ${
            incorrect
              ? 'font-medium text-[#b91c1c] dark:text-[#f87171]'
              : 'text-[#5c5c56] dark:text-[#a3a199]'
          }`}
        >
          {incorrect ? 'Incorrect password. Try again.' : 'Enter the password to open this PDF.'}
        </p>

        <input
          ref={inputRef}
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          aria-label="PDF password"
          placeholder="Password"
          className="mt-3 h-10 w-full rounded-xl bg-[#1a1a18]/[0.06] px-3.5 text-[13px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#f2f0eb]/30"
        />

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] px-4 text-[12.5px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14] dark:focus-visible:ring-[#f2f0eb]/30"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!value}
            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/30 dark:bg-[#f2f0eb] dark:text-[#141412] dark:focus-visible:ring-[#f2f0eb]/30"
          >
            Open
          </button>
        </div>
      </form>
    </div>
  );
}

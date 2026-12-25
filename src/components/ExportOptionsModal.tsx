import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Eye, EyeOff, Loader2, Lock, Stamp, X } from 'lucide-react';
import type {
  ExportStampOptions,
  PageNumberFormat,
  PageNumberPosition,
  WatermarkColor,
  WatermarkSize,
} from '../lib/exportPdf';
import { useModalTransition } from '../lib/useModalTransition';
import { PasswordStrengthBar } from './ProtectPdfModal';

interface ExportOptionsModalProps {
  open: boolean;
  fileName: string;
  isExporting: boolean;
  onConfirm: (stamps: ExportStampOptions, password?: string) => void;
  onCancel: () => void;
}

const POSITION_OPTIONS: ReadonlyArray<{ id: PageNumberPosition; label: string }> = [
  { id: 'bottom-left', label: 'B. Left' },
  { id: 'bottom-center', label: 'B. Center' },
  { id: 'bottom-right', label: 'B. Right' },
  { id: 'top-left', label: 'T. Left' },
  { id: 'top-center', label: 'T. Center' },
  { id: 'top-right', label: 'T. Right' },
];

const WATERMARK_PRESETS = ['CONFIDENTIAL', 'DRAFT', 'COPY', 'FINAL'] as const;

const WATERMARK_COLORS: ReadonlyArray<{
  id: WatermarkColor;
  label: string;
  hex: string;
}> = [
  { id: 'charcoal', label: 'Charcoal', hex: '#474742' },
  { id: 'slate', label: 'Slate', hex: '#526175' },
  { id: 'red', label: 'Red', hex: '#b82424' },
  { id: 'blue', label: 'Blue', hex: '#244fad' },
];

const WATERMARK_SIZES: ReadonlyArray<{ id: WatermarkSize; label: string }> = [
  { id: 'small', label: 'S' },
  { id: 'medium', label: 'M' },
  { id: 'large', label: 'L' },
];

export function ExportOptionsModal({
  open,
  fileName,
  isExporting,
  onConfirm,
  onCancel,
}: ExportOptionsModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [enableNumbers, setEnableNumbers] = useState(true);
  const [position, setPosition] = useState<PageNumberPosition>('bottom-center');
  const [format, setFormat] = useState<PageNumberFormat>('label-page-of-total');
  const [skipFirstPage, setSkipFirstPage] = useState(false);
  const [startNumber, setStartNumber] = useState(1);
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [hfAlign, setHfAlign] = useState<'left' | 'center' | 'right'>('left');
  const [watermarkText, setWatermarkText] = useState('');
  const [opacity, setOpacity] = useState(0.18);
  const [diagonal, setDiagonal] = useState(true);
  const [wmColor, setWmColor] = useState<WatermarkColor>('charcoal');
  const [wmSize, setWmSize] = useState<WatermarkSize>('medium');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!mounted) {
      setError('');
      setPassword('');
      setShowPassword(false);
    }
  }, [mounted]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExporting, onCancel, open]);

  if (!mounted) return null;

  const handleSubmit = () => {
    if (password.length > 0 && password.length < 4) {
      setError('Password must be at least 4 characters (or leave empty).');
      return;
    }
    setError('');
    const trimmedHeader = headerText.trim();
    const trimmedFooter = footerText.trim();
    const safeStart = Math.max(1, Math.min(9999, Math.floor(startNumber || 1)));
    const stamps: ExportStampOptions = {
      pageNumbers: enableNumbers
        ? {
            enabled: true,
            position,
            format,
            skipFirstPage,
            startNumber: safeStart,
          }
        : undefined,
      headerFooter:
        trimmedHeader || trimmedFooter
          ? {
              headerText: trimmedHeader || undefined,
              footerText: trimmedFooter || undefined,
              align: hfAlign,
            }
          : undefined,
      watermark: watermarkText.trim()
        ? {
            text: watermarkText.trim(),
            opacity,
            diagonal,
            color: wmColor,
            size: wmSize,
          }
        : undefined,
    };
    onConfirm(stamps, password.length >= 4 ? password : undefined);
  };

  const pillBtn =
    'inline-flex h-7 cursor-pointer items-center justify-center rounded-lg px-2 text-[11px] font-medium transition-colors';
  const pillActive = 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]';
  const pillIdle =
    'bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.09] dark:hover:text-[#f2f0eb]';

  const safeStartPreview = Math.max(1, Math.floor(startNumber || 1));
  const previewSamplePage = skipFirstPage ? safeStartPreview : safeStartPreview;
  const previewSampleTotal = skipFirstPage ? safeStartPreview + 2 : safeStartPreview + 3;
  const previewNumberLabel =
    format === 'label-page-of-total'
      ? `Page ${previewSamplePage} of ${previewSampleTotal}`
      : format === 'page-of-total'
        ? `${previewSamplePage} / ${previewSampleTotal}`
        : `${previewSamplePage}`;
  const previewWmHex =
    WATERMARK_COLORS.find((c) => c.id === wmColor)?.hex ?? '#474742';
  const previewWmSizeClass =
    wmSize === 'small' ? 'text-[10px]' : wmSize === 'large' ? 'text-[17px]' : 'text-[13px]';
  const previewNumPosClass =
    position === 'top-left'
      ? 'top-1.5 left-2'
      : position === 'top-center'
        ? 'top-1.5 left-1/2 -translate-x-1/2'
        : position === 'top-right'
          ? 'top-1.5 right-2'
          : position === 'bottom-left'
            ? 'bottom-1.5 left-2'
            : position === 'bottom-right'
              ? 'bottom-1.5 right-2'
              : 'bottom-1.5 left-1/2 -translate-x-1/2';
  const previewAlignClass =
    hfAlign === 'center' ? 'text-center' : hfAlign === 'right' ? 'text-right' : 'text-left';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-options-title"
      className={`fixed inset-0 z-[86] flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      onClick={() => {
        if (!isExporting) onCancel();
      }}
    >
      <div
        className={`flex max-h-[88dvh] w-full max-w-[436px] flex-col overflow-hidden rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 text-[#1a1a18] shadow-[0_28px_72px_rgba(26,26,24,0.24)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:text-[#f2f0eb] dark:shadow-[0_28px_80px_rgba(0,0,0,0.7)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.1]">
                <Stamp className="h-4 w-4 opacity-85" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="export-options-title" className="text-[15.5px] font-semibold leading-tight">
                  Page Numbers &amp; Stamp
                </h2>
                <p className="mt-0.5 truncate text-[11.5px] text-[#5c5c56] dark:text-[#a3a199]">
                  {fileName}
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isExporting}
            aria-label="Close export options"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] active:scale-95 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-2">
          {/* Live Page Preview */}
          <div className="flex items-center justify-center rounded-2xl bg-[#1a1a18]/[0.04] px-4 py-3 dark:bg-[#f2f0eb]/[0.04]">
            <div className="relative h-[138px] w-[108px] overflow-hidden rounded-xl border border-[#1a1a18]/[0.12] bg-white shadow-[0_8px_22px_rgba(26,26,24,0.12)]">
              {/* Subtle mock paper lines */}
              <div aria-hidden="true" className="absolute inset-x-3 top-7 space-y-1.5 opacity-20">
                <div className="h-1 w-4/5 rounded-full bg-[#1a1a18]" />
                <div className="h-1 w-full rounded-full bg-[#1a1a18]" />
                <div className="h-1 w-11/12 rounded-full bg-[#1a1a18]" />
                <div className="h-1 w-2/3 rounded-full bg-[#1a1a18]" />
                <div className="h-1 w-full rounded-full bg-[#1a1a18] mt-2.5" />
                <div className="h-1 w-5/6 rounded-full bg-[#1a1a18]" />
                <div className="h-1 w-3/4 rounded-full bg-[#1a1a18]" />
                <div className="h-1 w-11/12 rounded-full bg-[#1a1a18]" />
              </div>

              {headerText.trim() ? (
                <div
                  className={`absolute inset-x-2 top-1.5 truncate text-[6px] font-medium text-[#52524c] ${previewAlignClass}`}
                >
                  {headerText.trim()}
                </div>
              ) : null}

              {watermarkText.trim() ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden px-1"
                >
                  <span
                    style={{
                      color: previewWmHex,
                      opacity: Math.max(0.14, opacity * 1.4),
                      transform: diagonal ? 'rotate(-35deg)' : 'none',
                    }}
                    className={`font-sans font-bold tracking-wider whitespace-nowrap select-none ${previewWmSizeClass}`}
                  >
                    {watermarkText.trim()}
                  </span>
                </div>
              ) : null}

              {footerText.trim() ? (
                <div
                  className={`absolute inset-x-2 bottom-1.5 truncate text-[6px] font-medium text-[#52524c] ${previewAlignClass}`}
                >
                  {footerText
                    .trim()
                    .replace(/\{page\}/gi, String(previewSamplePage))
                    .replace(/\{total\}/gi, String(previewSampleTotal))}
                </div>
              ) : null}

              {enableNumbers ? (
                <div
                  className={`absolute text-[6px] font-semibold whitespace-nowrap text-[#52524c] ${previewNumPosClass}`}
                >
                  {previewNumberLabel}
                </div>
              ) : null}
            </div>
            <div className="ml-4 max-w-[190px] text-[11.5px] leading-relaxed text-[#5c5c56] dark:text-[#a3a199]">
              <p className="font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">Live preview</p>
              <p className="mt-0.5">
                {skipFirstPage ? 'Cover page stays unmarked. ' : ''}
                {watermarkText.trim()
                  ? `Watermark applied to every page at ${Math.round(opacity * 100)}%.`
                  : enableNumbers
                    ? `Starting at ${safeStartPreview} · ${previewNumberLabel}.`
                    : 'Turn on page numbers or add a watermark below.'}
              </p>
            </div>
          </div>

          {/* Page Numbers */}
          <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-3.5 dark:bg-[#f2f0eb]/[0.05]">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px] font-medium">Page numbers</span>
              <input
                type="checkbox"
                checked={enableNumbers}
                onChange={(e) => setEnableNumbers(e.target.checked)}
                className="h-4 w-4 accent-[#1a1a18] dark:accent-[#f2f0eb]"
              />
            </label>
            {enableNumbers ? (
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]">
                  {POSITION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPosition(opt.id)}
                      className={`${pillBtn} ${position === opt.id ? pillActive : pillIdle}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]">
                  <button
                    type="button"
                    onClick={() => setFormat('number')}
                    className={`${pillBtn} ${format === 'number' ? pillActive : pillIdle}`}
                  >
                    1, 2, 3
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('page-of-total')}
                    className={`${pillBtn} ${format === 'page-of-total' ? pillActive : pillIdle}`}
                  >
                    1 / N
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('label-page-of-total')}
                    className={`${pillBtn} ${format === 'label-page-of-total' ? pillActive : pillIdle}`}
                  >
                    Page 1 of N
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 pt-0.5 text-[11.5px] text-[#5c5c56] dark:text-[#a3a199]">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={skipFirstPage}
                      onChange={(e) => setSkipFirstPage(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#1a1a18] dark:accent-[#f2f0eb]"
                    />
                    <span>Skip cover page</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Start at</span>
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={startNumber}
                      onChange={(e) =>
                        setStartNumber(Math.max(1, Math.min(9999, Number(e.target.value) || 1)))
                      }
                      aria-label="Starting page number"
                      className="font-mono-tabular h-7 w-14 rounded-lg bg-[#1a1a18]/[0.07] px-2 text-center text-[11.5px] font-medium text-[#1a1a18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:focus-visible:ring-[#f2f0eb]/30"
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </div>

          {/* Watermark */}
          <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-3.5 dark:bg-[#f2f0eb]/[0.05]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-medium">Watermark (optional)</p>
              {watermarkText.trim() ? (
                <button
                  type="button"
                  onClick={() => setWatermarkText('')}
                  className="cursor-pointer text-[11px] font-medium text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {WATERMARK_PRESETS.map((preset) => {
                const active = watermarkText.trim().toUpperCase() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setWatermarkText(active ? '' : preset)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-wide transition-colors ${
                      active
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]'
                        : 'bg-[#1a1a18]/[0.07] text-[#5c5c56] hover:bg-[#1a1a18]/[0.13] hover:text-[#1a1a18] dark:bg-[#f2f0eb]/[0.08] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.15] dark:hover:text-[#f2f0eb]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="Or type custom watermark text"
              aria-label="Watermark text"
              className="mt-2 h-9 w-full rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#f2f0eb]/30"
            />
            {watermarkText.trim() ? (
              <div className="mt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label className="flex flex-1 items-center gap-2 text-[11.5px] text-[#5c5c56] dark:text-[#a3a199]">
                    <span>Opacity</span>
                    <input
                      type="range"
                      min={0.06}
                      max={0.45}
                      step={0.02}
                      value={opacity}
                      onChange={(e) => setOpacity(Number(e.target.value))}
                      className="flex-1 accent-[#1a1a18] dark:accent-[#f2f0eb]"
                    />
                    <span className="font-mono-tabular w-8 text-right">
                      {Math.round(opacity * 100)}%
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setDiagonal((prev) => !prev)}
                    className={`${pillBtn} ${diagonal ? pillActive : pillIdle}`}
                  >
                    Diagonal
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5" role="group" aria-label="Watermark color">
                    {WATERMARK_COLORS.map((c) => {
                      const active = wmColor === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setWmColor(c.id)}
                          aria-label={`${c.label} watermark`}
                          title={c.label}
                          style={{ backgroundColor: c.hex }}
                          className={`h-5 w-5 cursor-pointer rounded-full transition-transform ${
                            active
                              ? 'scale-110 ring-2 ring-[#1a1a18] ring-offset-2 ring-offset-[#fbfaf7] dark:ring-[#f2f0eb] dark:ring-offset-[#1c1c19]'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>

                  <div
                    role="group"
                    aria-label="Watermark size"
                    className="flex items-center gap-0.5 rounded-lg bg-[#1a1a18]/[0.06] p-0.5 dark:bg-[#f2f0eb]/[0.07]"
                  >
                    {WATERMARK_SIZES.map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => setWmSize(sz.id)}
                        className={`inline-flex h-6 w-7 cursor-pointer items-center justify-center rounded-md text-[10.5px] font-semibold transition-colors ${
                          wmSize === sz.id ? pillActive : pillIdle
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Custom Header & Footer */}
          <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-3.5 dark:bg-[#f2f0eb]/[0.05]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-medium">Header &amp; Footer (optional)</p>
              <div className="flex gap-0.5 rounded-lg bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]">
                {(['left', 'center', 'right'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setHfAlign(a)}
                    className={`inline-flex h-6 cursor-pointer items-center justify-center rounded-md px-2 text-[10.5px] font-medium capitalize transition-colors ${
                      hfAlign === a ? pillActive : pillIdle
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2.5 space-y-2">
              <input
                type="text"
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder="Header text (e.g. Project Notes)"
                aria-label="Custom header text"
                className="h-9 w-full rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#f2f0eb]/30"
              />
              <input
                type="text"
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="Footer text (supports {page} and {total})"
                aria-label="Custom footer text"
                className="h-9 w-full rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#f2f0eb]/30"
              />
            </div>
          </div>

          {/* Optional Password */}
          <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-3.5 dark:bg-[#f2f0eb]/[0.05]">
            <label className="flex items-center justify-between gap-2 text-[13px] font-medium">
              <span className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                <span>Encrypt with password</span>
              </span>
              <span className="text-[10.5px] font-medium text-[#5c5c56] dark:text-[#a3a199]">
                AES-256
              </span>
            </label>
            <div className="relative mt-2">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Optional (min. 4 characters)"
                aria-label="Optional export password"
                className="h-9 w-full rounded-xl bg-[#1a1a18]/[0.06] pr-9 pl-3 text-[12.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#f2f0eb]/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-1 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]"
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <PasswordStrengthBar password={password} />
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-[#b91c1c]/[0.09] px-3 py-2 text-[12px] font-medium text-[#b91c1c] dark:bg-[#f87171]/[0.14] dark:text-[#f87171]"
            >
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 px-6 pt-3 pb-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isExporting}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] px-4 text-[13px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isExporting}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1a1a18] px-5 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#f2f0eb] dark:text-[#141412]"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : password.length >= 4 ? (
              <Lock className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isExporting
                ? 'Exporting…'
                : password.length >= 4
                  ? 'Export Locked'
                  : 'Export PDF'}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

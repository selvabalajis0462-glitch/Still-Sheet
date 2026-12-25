import { useState } from 'react';
import { ChevronDown, ChevronUp, HardDrive, Trash2 } from 'lucide-react';
import { formatFileSize, type OfflineStorageSummary } from '../lib/recentDocs';

interface OfflineStoragePanelProps {
  summary: OfflineStorageSummary | null;
  onRemoveCachedPdf: (name: string) => void;
  onClearAllCached: () => void;
}

export function OfflineStoragePanel({
  summary,
  onRemoveCachedPdf,
  onClearAllCached,
}: OfflineStoragePanelProps) {
  const [expanded, setExpanded] = useState(false);

  if (!summary) return null;

  const totalLabel =
    summary.cachedBytes > 0 ? formatFileSize(summary.cachedBytes) : '0 KB';
  const quotaLabel =
    summary.quotaBytes && summary.quotaBytes > 0
      ? formatFileSize(summary.quotaBytes)
      : null;

  const usageRatio =
    summary.quotaBytes && summary.quotaBytes > 0
      ? Math.min(1, (summary.usageBytes ?? summary.cachedBytes) / summary.quotaBytes)
      : null;

  const barPercent = usageRatio !== null ? Math.max(usageRatio > 0 ? 2 : 0, usageRatio * 100) : 0;

  return (
    <section
      aria-label="Offline storage manager"
      className="mx-auto w-full max-w-2xl rounded-2xl bg-[#1a1a18]/[0.045] p-3.5 sm:p-4 dark:bg-[#f2f0eb]/[0.055]"
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl bg-transparent text-left transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:focus-visible:ring-[#f2f0eb]/25"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1a1a18]/[0.07] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb]"
          >
            <HardDrive className="h-4 w-4" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[13px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                Offline Storage
              </span>
              <span className="font-mono-tabular text-[11px] font-medium text-[#5c5c56] dark:text-[#a3a199]">
                {summary.cachedCount} {summary.cachedCount === 1 ? 'PDF' : 'PDFs'} · {totalLabel}
                {quotaLabel ? ` of ${quotaLabel}` : ''}
              </span>
            </div>

            {usageRatio !== null ? (
              <div
                aria-hidden="true"
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a18]/[0.09] dark:bg-[#f2f0eb]/[0.12]"
              >
                <div
                  style={{ width: `${barPercent}%` }}
                  className="h-full rounded-full bg-[#1a1a18]/75 transition-all duration-300 dark:bg-[#5de8e0]/80"
                />
              </div>
            ) : null}
          </div>

          <span className="shrink-0 text-[#5c5c56] dark:text-[#a3a199]" aria-hidden="true">
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>
      </div>

      {expanded ? (
        <div className="mt-3 pt-3 border-t border-[#1a1a18]/[0.07] dark:border-[#f2f0eb]/[0.08]">
          {summary.entries.length > 0 ? (
            <>
              <ul className="space-y-1">
                {summary.entries.map((item) => (
                  <li
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-[#1a1a18]/[0.04] dark:hover:bg-[#f2f0eb]/[0.05]"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        title={item.name}
                        className="truncate text-[12.5px] font-medium text-[#1a1a18] dark:text-[#f2f0eb]"
                      >
                        {item.name}
                      </p>
                      <p className="font-mono-tabular text-[10.5px] text-[#5c5c56] dark:text-[#a3a199]">
                        {formatFileSize(item.bytes) || 'Cached'} · Available offline
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveCachedPdf(item.name)}
                      aria-label={`Remove offline copy of ${item.name}`}
                      title="Remove offline copy"
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#b91c1c]/10 hover:text-[#b91c1c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#a3a199] dark:hover:bg-[#f87171]/15 dark:hover:text-[#f87171] dark:focus-visible:ring-[#f2f0eb]/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={onClearAllCached}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#1a1a18]/[0.07] px-3 text-[11.5px] font-medium text-[#1a1a18] transition-colors hover:bg-[#b91c1c]/12 hover:text-[#b91c1c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f87171]/15 dark:hover:text-[#f87171] dark:focus-visible:ring-[#f2f0eb]/25"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear offline copies</span>
                </button>
              </div>
            </>
          ) : (
            <p className="px-1 py-1 text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
              No PDFs are saved in offline storage yet. Opened PDFs are automatically cached for offline reading.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}

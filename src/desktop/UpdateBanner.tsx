// Prompt-before-download update banner for Memoria Windows Desktop.
// Uses only design tokens from src/styles/theme.css (zero raw colors) and 44px minimum targets.

import type { UpdaterState } from './updater';

export interface UpdateBannerProps {
  state: UpdaterState;
  onInstall: () => void;
  onLater: () => void;
}

export function UpdateBanner({ state, onInstall, onLater }: UpdateBannerProps) {
  if (state.status === 'idle' || !state.version) return null;

  const busy = state.status === 'downloading' || state.status === 'installing';
  const progressLabel =
    state.status === 'installing'
      ? 'Installing update...'
      : state.progressPercent !== null
        ? `Downloading ${state.progressPercent}%`
        : 'Downloading update...';

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Desktop update available"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '12px 16px',
        borderRadius: '14px',
        background: 'var(--surface-1)',
        border: '1px solid var(--line-strong)',
        color: 'var(--text)',
      }}
    >
      <div style={{ minWidth: 0, flex: '1 1 220px' }}>
        <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
          Memoria {state.version} is ready
        </div>
        {state.status === 'error' && state.errorMessage ? (
          <div style={{ color: 'var(--danger)', fontSize: '0.85rem', marginTop: '2px' }}>
            {state.errorMessage}
          </div>
        ) : busy ? (
          <div style={{ color: 'var(--text-2)', fontSize: '0.85rem', marginTop: '2px' }}>
            {progressLabel}
          </div>
        ) : state.notes ? (
          <div style={{ color: 'var(--text-2)', fontSize: '0.85rem', marginTop: '2px' }}>
            {state.notes}
          </div>
        ) : null}
        {busy && (
          <div
            role="progressbar"
            aria-valuenow={state.progressPercent ?? undefined}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              marginTop: '8px',
              height: '6px',
              borderRadius: '999px',
              background: 'var(--fill)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${state.progressPercent ?? 25}%`,
                background: 'var(--accent)',
              }}
            />
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
        <button
          type="button"
          onClick={onLater}
          disabled={busy}
          style={{
            minHeight: '44px',
            padding: '0 16px',
            borderRadius: '999px',
            border: '1px solid var(--border)',
            background: 'var(--secondary)',
            color: 'var(--text)',
            cursor: busy ? 'not-allowed' : 'pointer',
            fontWeight: 500,
          }}
        >
          Later
        </button>
        <button
          type="button"
          onClick={onInstall}
          disabled={busy}
          style={{
            minHeight: '44px',
            padding: '0 18px',
            borderRadius: '999px',
            border: 'none',
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            cursor: busy ? 'not-allowed' : 'pointer',
            fontWeight: 600,
          }}
        >
          {busy ? 'Updating...' : 'Download & Install'}
        </button>
      </div>
    </aside>
  );
}

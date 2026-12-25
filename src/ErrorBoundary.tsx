import { WarningIcon } from './components/icons';
import { Component, type ReactNode } from 'react';
import { Button, EmptyState } from './components';

/** Keeps one region's failure from taking down the shell. Give it a key so that leaving the screen resets it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="screen" role="alert">
        <EmptyState icon={WarningIcon} title="This screen stopped" description="The rest of the app still works. Your saved data is not affected." action={<Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>} />
      </div>
    );
  }
}

import { useState } from 'react';
import { Button } from '../../components';
import { useAppData } from '../../core/data-context';
import { clearRecordings } from '../../core/recordings';
import { applyUpdate, useUpdateReady } from '../../pwa';
import { useSaveCopy } from './use-save-copy';
import './core-hub.css';

export function AppControls() {
  const { status, reset } = useAppData();
  const update = useUpdateReady();
  const copy = useSaveCopy();
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy' | 'cancelled' | 'done' | 'failed'>('idle');
  const asking = step === 'confirm' || step === 'busy';

  const confirm = () => {
    setStep('busy');
    reset().then(clearRecordings).then(() => setStep('done'), () => setStep('failed'));
  };
  // Read after the reset has rendered, so a save that failed is never reported as done.
  const message = step === 'failed' ? 'The reset did not work. Sync is off on this device. Try again.'
    : step !== 'done' ? ''
      : status.state === 'volatile' ? 'Sample data is showing, but it could not be saved. Your old data may return when the app reopens.'
        : 'Sample data restored. Sync is off on this device.';

  return (
    <section className="core-hub-section core-hub-app" aria-labelledby="core-hub-app">
      <h2 className="group-header" id="core-hub-app">App</h2>
      {update && (
        <div className="core-hub-panel core-hub-update">
          <p className="row-title">A new version is ready.</p>
          <Button variant="primary" block onClick={applyUpdate}>Update</Button>
        </div>
      )}
      <div className="core-hub-panel core-hub-danger">
        <h3 className="row-title">Danger zone</h3>
        {asking ? (
          <>
            <p className="core-hub-text" id="core-hub-reset-warning">This deletes your notes, logs and settings on this device and loads sample data. It cannot be undone, so save a copy first if anything here is yours. Sync turns off on this device, and your other devices keep what they have.</p>
            <div className="core-hub-actions" role="group" aria-labelledby="core-hub-reset-warning">
              <Button autoFocus onClick={() => setStep('cancelled')} disabled={step === 'busy'}>Cancel</Button>
              <Button onClick={() => void copy.save()} disabled={step === 'busy' || copy.saving}>Save a copy first</Button>
              <Button variant="destructive" onClick={confirm} disabled={step === 'busy'}>Delete and reset</Button>
            </div>
            <p className={copy.said.bad ? 'core-hub-error' : 'core-hub-text'} role="status">{copy.said.text}</p>
          </>
        ) : (
          // Focus comes back here when the question closes.
          <Button className="core-hub-reset" autoFocus={step !== 'idle'} onClick={() => setStep('confirm')}>Reset sample data</Button>
        )}
        <p className={step === 'failed' || (step === 'done' && status.state === 'volatile') ? 'core-hub-error' : 'core-hub-text'} role="status">{message}</p>
      </div>
    </section>
  );
}

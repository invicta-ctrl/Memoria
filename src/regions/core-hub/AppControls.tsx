import { Button } from '../../components';
import { applyUpdate, useUpdateReady } from '../../pwa';
import './core-hub.css';

export function AppControls() {
  const update = useUpdateReady();
  if (!update) return null;
  return (
    <section className="core-hub-section core-hub-app" aria-labelledby="core-hub-app">
      <h2 className="group-header" id="core-hub-app">App</h2>
      <div className="core-hub-panel core-hub-update">
        <p className="row-title">A new version is ready.</p>
        <Button variant="primary" block onClick={applyUpdate}>Update</Button>
      </div>
    </section>
  );
}

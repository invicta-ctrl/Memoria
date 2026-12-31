// Said on every screen while this device holds an account that was erased: nothing is sent until the person decides.
import { buttonVariants } from '../components';
import { useSync } from '../core/sync-client';

export default function Erased() {
  if (useSync().state !== 'erased') return null;
  return (
    <div className="banner banner-warning" role="alert">
      <p>This Memoria was erased. This device still holds what was in it.</p>
      <a className={buttonVariants({ variant: 'secondary' })} href={`${window.location.hash.split('?')[0]}?core`}>Decide in Core</a>
    </div>
  );
}

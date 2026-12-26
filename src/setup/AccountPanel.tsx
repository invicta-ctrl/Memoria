// The owner's place in the Core sheet: the profile and the way out.
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { getAccount, signOut } from '../core/account';
import { navigate } from '../core/router';
import { goToSignIn } from '../core/signed-out';

export function AccountPanel() {
  const [username, setUsername] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void getAccount().then((answer) => { if (answer.ok) setUsername(answer.value.username); });
  }, []);
  const leave = async () => {
    const answer = await signOut();
    if (answer.ok) goToSignIn();
    else setError(answer.message);
  };
  return (
    <section className="core-hub-section" aria-labelledby="core-hub-account">
      <h2 className="group-header" id="core-hub-account">Account</h2>
      <div className="core-hub-panel">
        <p className="core-hub-text">{username ? `Signed in as ${username}. ` : ''}Signing out keeps what is saved on this device.</p>
        <div className="core-hub-actions">
          <Button onClick={() => navigate('#/setup/profile')}>Your profile</Button>
          <Button onClick={() => void leave()}>Sign out</Button>
        </div>
        <p className="core-hub-error" role="alert">{error}</p>
      </div>
    </section>
  );
}

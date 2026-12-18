'use client';
import { useEffect, useState } from 'react';

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Offers "Install app" on the farm PC and Android tablets and phones (Chrome and Edge show the offer). */
export function InstallButton() {
  const [ask, setAsk] = useState<Prompt | null>(null);
  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault();
      setAsk(e as Prompt);
    };
    window.addEventListener('beforeinstallprompt', keep);
    window.addEventListener('appinstalled', () => setAsk(null));
    return () => window.removeEventListener('beforeinstallprompt', keep);
  }, []);
  if (!ask) return null;
  return (
    <button
      className="install"
      onClick={async () => {
        await ask.prompt();
        await ask.userChoice;
        setAsk(null);
      }}
    >
      Install app on this device
    </button>
  );
}

export function InstallHelp() {
  return (
    <div className="install-help">
      <p>
        Install it once on each device. It then opens from its own icon, full screen, like any other app. The records
        are online, so the PC, tablets and phones always show the same figures.
      </p>
      <ul>
        <li>
          <b>Farm PC (Chrome or Edge):</b> open the address, then click the install icon at the right end of the address
          bar, or the button in the menu.
        </li>
        <li>
          <b>Android tablet or phone (Chrome):</b> menu ⋮, then <i>Add to Home screen</i> or <i>Install app</i>.
        </li>
        <li>
          <b>iPad or iPhone (Safari):</b> the Share button, then <i>Add to Home Screen</i>.
        </li>
      </ul>
    </div>
  );
}

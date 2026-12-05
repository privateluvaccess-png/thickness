import './polyfills';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import App from './App';
import './index.css';

// The manifest must be reachable at your deployed frontend domain.
const manifestUrl = `${window.location.origin}/tonconnect-manifest.json`;
// Where wallets send people back to after they approve a payment.
const returnUrl = import.meta.env.VITE_TWA_RETURN_URL || 'https://t.me/Thicknessssbot?startapp';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TonConnectUIProvider
      manifestUrl={manifestUrl}
      actionsConfiguration={{ twaReturnUrl: returnUrl }}
    >
      <App />
    </TonConnectUIProvider>
  </React.StrictMode>
);

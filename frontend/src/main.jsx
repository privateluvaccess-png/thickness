import './polyfills';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import App from './App';
import './index.css';

// The manifest must be reachable at your deployed frontend domain.
const manifestUrl = `${window.location.origin}/tonconnect-manifest.json`;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TonConnectUIProvider
      manifestUrl={manifestUrl}
      actionsConfiguration={import.meta.env.VITE_TWA_RETURN_URL ? { twaReturnUrl: import.meta.env.VITE_TWA_RETURN_URL } : undefined}
    >
      <App />
    </TonConnectUIProvider>
  </React.StrictMode>
);

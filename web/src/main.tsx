import './fas-capabilities/pwa';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { keepFrameStill } from './lib/frame';
import { keepForOffline } from './lib/offline';

keepFrameStill();
keepForOffline();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

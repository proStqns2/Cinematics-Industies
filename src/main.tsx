import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// Reversible, opt-in visual proposal flag. Defaults to the current theme unless explicitly selected.
const visualPaletteFlag = new URLSearchParams(window.location.search).get('palette');
if (visualPaletteFlag === 'PALETTE-V1') {
  document.documentElement.dataset.siPalette = visualPaletteFlag;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

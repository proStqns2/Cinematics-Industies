import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { CinematicsIntroOverlay } from './components/spark/CinematicsIntroOverlay';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <CinematicsIntroOverlay />
  </StrictMode>
);

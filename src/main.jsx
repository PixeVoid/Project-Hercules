import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import { autoGlass } from './liquidGlass.js';
import '@fontsource-variable/dm-sans';
import './index.css';

// Theme before first paint.
const pref = localStorage.getItem('ttd-theme');
const dark = pref ? pref === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.classList.toggle('dark', dark);

// SVG-filter refraction in backdrop-filter only works in Chromium; everyone else keeps the frosted blur.
if (navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand))) document.documentElement.classList.add('lg-refract');

registerSW({ immediate: true });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Cards and small buttons refract too (the big surfaces are attached in App/SettingsSheet).
autoGlass([
  ['.card', { bezel: 20, scale: 34 }],
  ['.icon-btn', { bezel: 14, scale: 50 }],
  ['.btn-ghost', { bezel: 14, scale: 40 }],
]);

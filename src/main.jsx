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

// Every glass surface gets live refraction (Chromium); others keep the frosted CSS blur.
autoGlass([
  ['.card', { bezel: 24, scale: 46, blur: 1 }],
  ['.icon-btn', { bezel: 18, scale: 80, blur: 1 }],
  ['.btn-ghost', { bezel: 18, scale: 60, blur: 1 }],
  ['.glass-dark', { bezel: 26, scale: 90, blur: 1 }],
]);

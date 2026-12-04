import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import { autoGlass } from './liquidGlass.js';
import './pushSync.js';
import './install.js';
import { flushQueue } from './push.js';
import '@fontsource-variable/dm-sans';
import './index.css';

// Theme before first paint.
const pref = localStorage.getItem('ttd-theme');
const dark = pref ? pref === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.classList.toggle('dark', dark);

// SVG-filter refraction in backdrop-filter only works in Chromium; everyone else keeps the frosted blur.
// Live refraction (SVG displacement) is GPU-heavy: desktop Chromium with a mouse only. Phones and tablets get light CSS glass.
if (navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand)) && matchMedia('(min-width: 1024px) and (pointer: fine)').matches) document.documentElement.classList.add('lg-refract');

registerSW({ immediate: true });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Only the small round buttons get live refraction (they all share one cached filter).
// Cards and sheets use plain CSS glass: it costs nothing while scrolling or switching tabs.
autoGlass([['.icon-btn', { bezel: 18, scale: 80, blur: 1 }]]);

flushQueue();

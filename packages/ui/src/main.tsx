import React from 'react';
import { createRoot } from 'react-dom/client';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import '@xyflow/react/dist/style.css';
import './index.css';
import App from './App';

// One registration for the whole app; useGSAP scopes and reverts each timeline.
gsap.registerPlugin(useGSAP);

const container = document.getElementById('root');
if (!container) throw new Error('Root container #root is missing from index.html');

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

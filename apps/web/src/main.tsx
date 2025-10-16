import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import './styles/tailwind.css';

const rootEl = document.getElementById('root');
if (rootEl) {
	createRoot(rootEl).render(<App />);
}

// Register service worker for PWA (non-blocking)
if ('serviceWorker' in navigator) {
	window.addEventListener('load', () => {
		navigator.serviceWorker.register('/sw.js').catch(() => {/* ignore */});
	});
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import 'react-loading-skeleton/dist/skeleton.css';
import App from './App.tsx';
import { ensureLatestFrontendBuild } from './lib/ensureLatestFrontendBuild';

void ensureLatestFrontendBuild().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});

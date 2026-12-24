import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './shared/liveSync/liveSync.css';
import './shared/ui/appIcon.css';
import './shared/ui/uiKit.css';
import './shared/ui/appleDesign.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('React root element #root was not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
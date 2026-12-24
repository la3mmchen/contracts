import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { setLanguage } from './i18n'
import { loadConfig } from './services/config'

// Initialize theme to prevent flash of unstyled content
const initializeTheme = () => {
  const theme = localStorage.getItem('theme') || 'system';
  const root = document.documentElement;
  
  if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    root.classList.add('dark');
  } else if (theme === 'sepia') {
    root.classList.add('sepia');
  } else if (theme === 'black-and-white') {
    root.classList.add('black-and-white');
  } else {
    root.classList.add('light');
  }
};

// Initialize theme before rendering
initializeTheme();

// The language has to be known before the first render. loadConfig falls back
// to its defaults, so the app also starts when there is no config.
loadConfig().then((config) => {
  setLanguage(config.LANGUAGE);
  createRoot(document.getElementById("root")!).render(<App />);
});

import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { setLanguage } from './i18n'
import { loadConfig } from './services/config'

// Initialize theme to prevent flash of unstyled content
const initializeTheme = () => {
  const theme = localStorage.getItem('theme');
  // Anything else follows the system, also a saved theme that no longer exists.
  const isDark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.add(isDark ? 'dark' : 'light');
};

// Initialize theme before rendering
initializeTheme();

// The language has to be known before the first render. loadConfig falls back
// to its defaults, so the app also starts when there is no config.
loadConfig().then((config) => {
  setLanguage(config.LANGUAGE);
  createRoot(document.getElementById("root")!).render(<App />);
});

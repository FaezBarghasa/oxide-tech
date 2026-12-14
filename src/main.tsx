import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import 'vazirmatn/Round-Dots/misc/Farsi-Digits-Non-Latin/Vazirmatn-RD-FD-NL-font-face.css';
import 'vazirmatn/misc/Farsi-Digits-Non-Latin/Vazirmatn-FD-NL-font-face.css';
import '@fontsource-variable/vazirmatn';
import '@fontsource-variable/outfit';
import '@fontsource-variable/jetbrains-mono';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);

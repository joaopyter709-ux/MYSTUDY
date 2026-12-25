import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FirebaseAuthProvider } from './lib/firebaseAuthContext.tsx';
import { applyTheme, readStoredTheme } from './lib/theme.ts';
import './index.css';

applyTheme(readStoredTheme());

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <FirebaseAuthProvider>
      <App />
    </FirebaseAuthProvider>
  </ErrorBoundary>
);

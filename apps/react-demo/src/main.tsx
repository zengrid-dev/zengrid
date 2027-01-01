import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

import '../../../packages/core/src/styles.css';
import '../../../packages/core/src/features/loading/loading.styles.css';
import '../../../packages/core/src/features/column-resize/column-resize.styles.css';
import '../../../packages/core/src/features/column-drag/column-drag.styles.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

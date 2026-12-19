import React from 'react';
import { createRoot } from 'react-dom/client';
import Root from './Root';
import './styles/artico.css';
import './styles.css';
import './styles/workspace.css';
import './styles/minimo-artico-unified.css';
import './styles/typography.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);

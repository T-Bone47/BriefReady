import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/editorial.css';
import './styles/workbench.css';
import './styles/review.css';
import './styles/project.css';
import './styles/proposals.css';
import './styles/print.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

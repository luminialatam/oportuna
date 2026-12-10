import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './visual-system.css';
import { BrowserRouter } from 'react-router';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename="/app">
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

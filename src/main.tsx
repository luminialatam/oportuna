import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './visual-system.css';
import './opportunity-list-fix.css';
import { BrowserRouter } from 'react-router';

const isOpportunityCardsPreview = (import.meta as ImportMeta & { env: { DEV: boolean } }).env.DEV
  && window.location.pathname === '/app/__preview/cards';
const root = ReactDOM.createRoot(document.getElementById('root')!);

if (isOpportunityCardsPreview) {
  import('./OpportunityCardsPreview').then(({ default: Preview }) => root.render(<Preview />));
} else {
  root.render(<React.StrictMode><BrowserRouter basename="/app"><App /></BrowserRouter></React.StrictMode>);
}

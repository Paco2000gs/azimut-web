import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async';
// Base styles must load before any component stylesheet: component CSS overrides
// share specificity with .btn/.breadcrumbs, so source order decides the winner.
import './index.css'
import 'leaflet/dist/leaflet.css';
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary';
import { preloadRoute } from './routeChunks';

// The prerendered HTML stays on screen until this render replaces it, so wait
// for the current route's code-split chunk first: rendering earlier would swap
// the page for the Suspense fallback while the chunk downloads.
preloadRoute(window.location.pathname).then(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary>
        <HelmetProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </HelmetProvider>
      </ErrorBoundary>
    </React.StrictMode>,
  )
})

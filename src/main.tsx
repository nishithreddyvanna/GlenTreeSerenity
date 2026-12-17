import 'maplibre-gl/dist/maplibre-gl.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import './index.css';
import App from './App';
import { useTourStore } from './store/useTourStore';
import { mapView } from './lib/mapView';
import { sceneBus } from './lib/sceneBus';
import { rigEvents } from './scene/CameraRig';

// Dev-only QA hook (stripped from production builds): lets scripted checks read/drive the store.
if (import.meta.env.DEV) {
  window.__tour = useTourStore;
  Object.assign(window, { __mapView: mapView, __sceneBus: sceneBus, __rig: rigEvents });
  void import('./qa/houseWalker');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

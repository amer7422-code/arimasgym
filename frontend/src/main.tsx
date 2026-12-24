import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import InviteRatingPage, { ratingTokenFromHash } from './features/inviteRating/InviteRatingPage';
import './styles.css';
import './shared/liveSync/liveSync.css';
import './shared/ui/appIcon.css';
import './shared/ui/uiKit.css';
import './shared/ui/appleDesign.css';
import './shared/ui/appleDetails.css';
import './shared/ui/appleSymbols.css';
import './shared/ui/appleParts.css';
import './shared/ui/appleDark.css';
import { startAppearance } from './shared/appearance';
import { startDeviceDetails } from './shared/ui/deviceDetails';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('React root element #root was not found.');
}

startAppearance();
startDeviceDetails();

// SUB-INVITES-02: an invited guest's rating link opens its own page, with no sign-in and none of the staff app.
const ratingToken = ratingTokenFromHash(window.location.hash);

createRoot(rootElement).render(
  <StrictMode>
    {ratingToken ? <InviteRatingPage isArabic={!navigator.language.toLowerCase().startsWith('en')} token={ratingToken} /> : <App />}
  </StrictMode>,
);
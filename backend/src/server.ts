import { createApp } from './app.js';
import { config } from './config/env.js';
import { createGoogleVerifier } from './services/google.service.js';

const app = createApp({ googleVerifier: createGoogleVerifier(config.GOOGLE_CLIENT_ID) });
app.listen(config.PORT, () => console.log(`API listening on port ${config.PORT}`));

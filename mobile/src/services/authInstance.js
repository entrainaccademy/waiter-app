import { api, http } from './api.js';
import * as tokenStore from './tokenStore.js';
import * as session from './session.js';
import { createAuthService } from './authService.js';

export const authService = createAuthService({ api, tokenStore, session, abortAll: () => http.abortAll() });

// In-memory session holder (token never leaves memory except SecureStore, see tokenStore.js).
let token = null;

export const getToken = () => token;
export const setToken = (t) => {
  token = t || null;
};

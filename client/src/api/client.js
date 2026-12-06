import axios from 'axios';
import { clearSession, readToken } from '../utils/authStorage.js';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = readToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const message = error.response?.data?.error?.message || error.message || 'Something went wrong';
    if (status === 401 && !error.config?.url?.includes('/auth/login')) {
      clearSession();
      window.dispatchEvent(new CustomEvent('auth:logged-out'));
      if (window.location.pathname !== '/login') window.location.assign('/login');
    }
    if (status === 403 && /password change required/i.test(message)) {
      window.dispatchEvent(new CustomEvent('auth:password-change-required'));
    }
    // Action-level feedback is owned by the calling screen so the same failure
    // is never announced twice.
    return Promise.reject(error);
  },
);

export const get = (url, params) => api.get(url, { params }).then((response) => response.data.data);
export const getAbortable = (url, params, signal) => api
  .get(url, { params, signal })
  .then((response) => response.data.data);
export const post = (url, body) => api.post(url, body).then((response) => response.data.data);
export const patch = (url, body) => api.patch(url, body).then((response) => response.data.data);
export const del = (url) => api.delete(url).then((response) => response.data.data);
// Let the browser set the multipart boundary; never force application/json.
export const upload = (url, formData) => api
  .post(url, formData, { timeout: 60000, headers: { 'Content-Type': undefined } })
  .then((response) => response.data.data);
export const delData = (url, body) => api.delete(url, { data: body }).then((response) => response.data.data);
export const getMeta = (url, params) => api.get(url, { params }).then((response) => ({
  data: response.data.data,
  meta: response.data.meta,
}));
export const download = async (url, params, filename) => {
  const response = await api.get(url, { params, responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
};

export default api;

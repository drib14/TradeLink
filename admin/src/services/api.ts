// Admin Portal API Client
const PRODUCTION_BACKEND_ORIGIN = 'https://tradelink-backend.vercel.app';

const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_BASE_URL?.trim();

  // Keep browser authentication cookies first-party on Vercel via /api rewrite.
  if (import.meta.env.PROD && typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app')) {
    return '/api';
  }

  if (envUrl) return envUrl.replace(/\/+$/, '');
  if (import.meta.env.PROD) return `${PRODUCTION_BACKEND_ORIGIN}/api`;
  return '/api';
};

export const API_BASE_URL = getApiBaseUrl();

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface ApiResponse<T = any> {
  status: 'success' | 'error';
  message?: string;
  data?: T;
}

// Token storage (In-memory + Session storage to persist through page refresh)
let accessToken: string | null = null;

const ADMIN_STORAGE_KEY = 'tradelink_admin_token';

// Try to hydrate token from session storage on module initialization
try {
  if (typeof window !== 'undefined') {
    accessToken = sessionStorage.getItem(ADMIN_STORAGE_KEY) || localStorage.getItem(ADMIN_STORAGE_KEY) || null;
  }
} catch {}

export function setAccessToken(token: string | null) {
  accessToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        sessionStorage.setItem(ADMIN_STORAGE_KEY, token);
        localStorage.setItem(ADMIN_STORAGE_KEY, token);
      } else {
        sessionStorage.removeItem(ADMIN_STORAGE_KEY);
        localStorage.removeItem(ADMIN_STORAGE_KEY);
        localStorage.removeItem('tradelink_access_token');
      }
    }
  } catch {}
}

export function getAccessToken(): string | null {
  if (accessToken) return accessToken;
  try {
    if (typeof window !== 'undefined') {
      const stored = sessionStorage.getItem(ADMIN_STORAGE_KEY) || localStorage.getItem(ADMIN_STORAGE_KEY);
      if (stored) {
        accessToken = stored;
        return stored;
      }
    }
  } catch {}
  return null;
}

export async function attemptTokenRefresh(): Promise<string | null> {
  try {
    const csrfToken = getCsrfToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    const res = await fetch(`${API_BASE_URL}/admin-auth/refresh-token`, {
      method: 'POST',
      credentials: 'include',
      headers,
    });
    if (!res.ok) return null;
    const json = await res.json();
    const newToken = json.data?.accessToken;
    if (newToken) {
      setAccessToken(newToken);
      return newToken;
    }
    return null;
  } catch {
    return null;
  }
}

let memoryCsrfToken: string | null = null;

export function setCsrfToken(token: string) {
  if (!token) return;
  memoryCsrfToken = token;
  try {
    sessionStorage.setItem('tradelink_admin_csrf_token', token);
  } catch {}
}

export function getCsrfToken(): string | null {
  if (memoryCsrfToken) return memoryCsrfToken;
  try {
    const saved = sessionStorage.getItem('tradelink_admin_csrf_token');
    if (saved) {
      memoryCsrfToken = saved;
      return saved;
    }
  } catch {}
  return getCookie('XSRF-TOKEN') || getCookie('CSRF-TOKEN');
}

// Proactively pre-fetch CSRF token if not cached
let csrfFetchPromise: Promise<string | null> | null = null;
export async function ensureCsrfToken(): Promise<string | null> {
  const current = getCsrfToken();
  if (current) return current;
  if (csrfFetchPromise) return csrfFetchPromise;

  csrfFetchPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/csrf-token`, { credentials: 'include' });
      const headerToken = res.headers.get('x-csrf-token') || res.headers.get('x-xsrf-token');
      if (headerToken) {
        setCsrfToken(headerToken);
        return headerToken;
      }
      if (res.ok) {
        const json = await res.json();
        if (json.csrfToken) {
          setCsrfToken(json.csrfToken);
          return json.csrfToken;
        }
      }
    } catch {}
    return null;
  })();

  const token = await csrfFetchPromise;
  csrfFetchPromise = null;
  return token;
}

if (typeof window !== 'undefined') {
  ensureCsrfToken().catch(() => {});
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^|;\\s*)(' + name + ')=([^;]*)'));
  return match ? decodeURIComponent(match[3]) : null;
}

async function request<T = any>(
  method: HttpMethod,
  endpoint: string,
  body?: any
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  // Inject CSRF double-submit token on state-mutating requests
  const xsrfToken = getCsrfToken();
  if (xsrfToken && method !== 'GET') {
    headers['X-XSRF-TOKEN'] = xsrfToken;
    headers['X-CSRF-Token'] = xsrfToken;
  }

  const config: RequestInit = {
    method,
    headers,
    credentials: 'include',
  };

  let url = `${API_BASE_URL}${endpoint}`;
  if (body && method === 'GET') {
    const params = new URLSearchParams();
    Object.entries(body).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params.append(key, String(value));
      }
    });
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  } else if (body) {
    config.body = JSON.stringify(body);
  }

  const res = await fetch(url, config);
  const respCsrf = res.headers.get('x-csrf-token') || res.headers.get('x-xsrf-token');
  if (respCsrf) {
    setCsrfToken(respCsrf);
  }

  const json = await res.json();

  if (!res.ok) {
    throw {
      status: 'error',
      message: json.message || `Request failed with status ${res.status}`,
      statusCode: res.status,
    };
  }

  return json as ApiResponse<T>;
}

export const api = {
  get: <T = any>(endpoint: string, params?: Record<string, any>) => request<T>('GET', endpoint, params),
  post: <T = any>(endpoint: string, body?: any) => request<T>('POST', endpoint, body),
  put: <T = any>(endpoint: string, body?: any) => request<T>('PUT', endpoint, body),
  patch: <T = any>(endpoint: string, body?: any) => request<T>('PATCH', endpoint, body),
  delete: <T = any>(endpoint: string, body?: any) => request<T>('DELETE', endpoint, body),
};

/**
 * Fetch an admin-protected verification document (PDF or image) with Bearer auth
 * and return an in-memory object URL so iframes and images work even when cloud raw PDF delivery is ACL-protected.
 */
export async function fetchAdminDocumentBlob(
  urlOrPath: string
): Promise<{ blobUrl: string; mimeType: string; isPdf: boolean }> {
  const normalizedUrl = urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://') || urlOrPath.startsWith('data:') || urlOrPath.startsWith('blob:')
    ? urlOrPath
    : (urlOrPath.startsWith('/api/')
        ? `${API_BASE_URL}${urlOrPath.replace(/^\/api/, '')}`
        : `${API_BASE_URL}${urlOrPath.startsWith('/') ? '' : '/'}${urlOrPath}`);

  if (normalizedUrl.startsWith('data:') || normalizedUrl.startsWith('blob:')) {
    return {
      blobUrl: normalizedUrl,
      mimeType: normalizedUrl.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg',
      isPdf: normalizedUrl.startsWith('data:application/pdf')
    };
  }

  const doFetch = async (token: string | null) => {
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(normalizedUrl, {
      method: 'GET',
      headers,
      credentials: 'include',
    });
  };

  let res = await doFetch(getAccessToken());
  if (res.status === 401) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      res = await doFetch(refreshed);
    }
  }

  if (!res.ok) {
    let msg = `Failed to load document (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.message) msg = errJson.message;
    } catch {}
    throw new Error(msg);
  }

  const rawBlob = await res.blob();
  const headerMime = (res.headers.get('content-type') || rawBlob.type || '').toLowerCase();
  const isPdf = headerMime.includes('pdf') || urlOrPath.toLowerCase().includes('.pdf') || urlOrPath.toLowerCase().includes('studyload');
  const typedBlob = isPdf && !rawBlob.type.includes('pdf')
    ? new Blob([rawBlob], { type: 'application/pdf' })
    : rawBlob;

  return {
    blobUrl: URL.createObjectURL(typedBlob),
    mimeType: isPdf ? 'application/pdf' : (headerMime || 'image/jpeg'),
    isPdf
  };
}

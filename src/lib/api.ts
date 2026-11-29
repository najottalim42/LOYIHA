let memoryToken: string | null = null;
let activeBusinessId: number | null = null;
let unauthorizedHandler: ((reason?: string) => void) | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setActiveBusinessId(id: number | null) {
  activeBusinessId = id;
}

export function getActiveBusinessId(): number | null {
  return activeBusinessId;
}

export function setUnauthorizedHandler(handler: ((reason?: string) => void) | null) {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  details?: any;
  constructor(message: string, status: number, details?: any) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (activeBusinessId && path.startsWith('/api/store') && !headers.has('X-Business-Id')) {
    headers.set('X-Business-Id', String(activeBusinessId));
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    if (
      res.status === 401 &&
      !path.startsWith('/api/admin/auth/login') &&
      !path.startsWith('/api/admin/auth/setup') &&
      !path.startsWith('/api/store/auth/login') &&
      !path.startsWith('/api/store/auth/register')
    ) {
      unauthorizedHandler?.(json?.error);
    }
    throw new ApiError(json?.error || `HTTP ${res.status}`, res.status, json);
  }
  return json as T;
}

export async function downloadAuthorizedFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(path, { headers });
  if (!res.ok) {
    throw new Error('Hisobotni yuklab olishda xatolik');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type ApiFieldError = { field: string; message: string };

export class ApiError extends Error {
  status: number;
  details?: ApiFieldError[];
  fieldErrors: Record<string, string>;
  constructor(status: number, message: string, details?: ApiFieldError[]) {
    super(message);
    this.status = status;
    this.details = details;
    this.fieldErrors = {};
    for (const d of details ?? []) this.fieldErrors[d.field] = d.message;
  }
}

type Options = {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  formData?: FormData;
  signal?: AbortSignal;
};

const buildUrl = (path: string, query?: Options['query']) => {
  const url = `/api${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
};

async function request<T>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-karya-client': '1' };
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method: options.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'include',
      signal: options.signal,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) throw new ApiError(res.status, 'The server returned an unexpected response.');
    return (await res.text()) as unknown as T;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new CustomEvent('karya:unauthorized'));
    throw new ApiError(res.status, data.message ?? 'Something went wrong.', data.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Options['query'], signal?: AbortSignal) => request<T>(path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData) => request<T>(path, { method: 'POST', formData }),
};

export async function downloadFile(path: string, filename: string) {
  const res = await fetch(`/api${path}`, { credentials: 'include', headers: { 'x-karya-client': '1' } });
  if (!res.ok) {
    let message = 'Download failed.';
    try {
      const data = await res.json();
      message = data.message ?? message;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, message);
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

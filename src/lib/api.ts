import { auth } from './firebase.ts';

async function getBearerHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    ...(extra || {}),
  };
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    formData?: FormData;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const headers = await getBearerHeaders(
    options.formData ? undefined : { 'Content-Type': 'application/json' }
  );

  const response = await fetch(url, {
    method,
    headers,
    body: options.formData ? options.formData : options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    let fallbackMsg = `Request failed (${response.status})`;
    if (response.status === 413) {
      fallbackMsg = 'The uploaded file is too large. Please try a smaller PDF, DOCX, or TXT file.';
    } else if (response.status === 504 || response.status === 408) {
      fallbackMsg = 'The request timed out while processing. Please click Retry to try again.';
    } else if (response.status === 502 || response.status === 503) {
      fallbackMsg = 'The service is temporarily busy. Please try again in a few seconds.';
    }
    const err = new Error(data?.error || fallbackMsg) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data as T;
}

export async function downloadAuthenticatedFile(url: string, fallbackFileName: string): Promise<string> {
  const headers = await getBearerHeaders();
  const response = await fetch(url, { method: 'GET', headers });

  if (!response.ok) {
    let errMsg = `Download failed (${response.status})`;
    try {
      const json = await response.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // Ignore non-JSON errors
    }
    throw new Error(errMsg);
  }

  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const fileName = match?.[1] || fallbackFileName;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  return fileName;
}

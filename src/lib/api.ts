import { User } from 'firebase/auth';

export type AuthCredential =
  | { type: 'session'; token: string }
  | { type: 'firebase'; user: User };

export async function apiRequest<T>(
  cred: AuthCredential,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token =
    cred.type === 'session' ? cred.token : await cred.user.getIdToken();
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }
  return data as T;
}

export async function publicPost<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }
  return data as T;
}

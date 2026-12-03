/** Client-side GET for the `/api` read endpoints. Throws on any failure so callers can show it. */
export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok)
    throw new Error(res.status === 401 ? "Your session has expired" : `HTTP ${res.status}`);
  return (await res.json()) as T;
}

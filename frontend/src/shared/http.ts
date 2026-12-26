export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, url: string) {
    super(`Request failed with status ${status}: ${url}`);
    this.status = status;
  }
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new HttpError(response.status, url);
  return (await response.json()) as T;
}

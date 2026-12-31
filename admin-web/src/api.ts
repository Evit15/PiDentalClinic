type Data = Record<string, unknown>;
export async function post<T>(
  path: string,
  payload: Data,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/v1/staff" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-PiDental": "admin" },
    body: JSON.stringify(payload),
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (typeof window !== "undefined") {
    if (response.ok) window.dispatchEvent(new Event("staff-activity"));
    if (response.status === 401 && path)
      window.dispatchEvent(new Event("staff-expired"));
  }
  if (!response.ok) throw response.status;
  return response.json();
}

export function api<T>(action: string, payload: Data = {}) {
  return post<T>("", { action, ...payload });
}

export function request<T>(
  path: string,
  data: Data = {},
  signal?: AbortSignal,
) {
  return post<T>("/workspace/" + path, data, signal);
}

"use client";
import { useCallback, useEffect, useState } from "react";
export async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    ...(body !== undefined && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result?.success)
    throw new Error(result?.error?.message || `Request failed (${res.status})`);
  return result.data;
}
const pending = new Map<string, Promise<unknown>>();
export function useResource<T>(url: string | null) {
  const [revision, setRevision] = useState(0),
    [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: "" });
  const key = `${url}|${revision}`;
  useEffect(() => {
    if (!url) return;
    let active = true;
    const promise = pending.get(key) ?? api<T>(url);
    pending.set(key, promise);
    promise
      .then(
        (v) => {
          if (active) setState({ key, data: v as T });
        },
        (e) => {
          if (active) setState({ key, error: e.message });
        },
      )
      .finally(() => pending.delete(key));
    return () => {
      active = false;
    };
  }, [key, url]);
  const refresh = useCallback(() => setRevision((v) => v + 1), []);
  return {
    data: state.key === key ? state.data : undefined,
    error: state.key === key ? state.error : undefined,
    refresh,
  };
}
export function query(filters: Record<string, string | number | undefined | null>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters))
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  return params.size ? `?${params}` : "";
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : "Request failed";
}

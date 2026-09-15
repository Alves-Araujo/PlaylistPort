"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface UseApiOptions<T> {
  /** Poll interval in ms, or a function of the latest data (return null to stop polling). */
  refreshInterval?: number | ((data: T | undefined) => number | null);
  initialData?: T;
  /** Changing this value restarts polling (e.g. after an action re-activates a job). */
  restartKey?: unknown;
}

interface UseApiResult<T> {
  data: T | undefined;
  error: ApiClientError | null;
  loading: boolean;
  reload: () => Promise<void>;
  setData: (data: T) => void;
}

interface State<T> {
  url: string | null;
  data: T | undefined;
  error: ApiClientError | null;
}

/**
 * Minimal data hook: fetch on mount, optional polling (paused while the tab is hidden),
 * and manual reload. `url = null` disables fetching. Results for a previous URL are never
 * returned for a new one, so switching tabs shows a loading state instead of stale data.
 */
export function useApi<T>(url: string | null, options: UseApiOptions<T> = {}): UseApiResult<T> {
  const [state, setState] = useState<State<T>>(() => ({
    url: options.initialData !== undefined ? url : null,
    data: options.initialData,
    error: null,
  }));
  const dataRef = useRef<T | undefined>(options.initialData);
  const intervalRef = useRef(options.refreshInterval);

  useEffect(() => {
    intervalRef.current = options.refreshInterval;
  });

  const load = useCallback(async () => {
    if (!url) return;
    try {
      const result = await apiFetch<T>(url);
      dataRef.current = result;
      setState({ url, data: result, error: null });
    } catch (caught) {
      const error = caught instanceof ApiClientError ? caught : new ApiClientError("Something went wrong.", "INTERNAL", 0);
      setState((previous) => ({ url, data: previous.url === url ? previous.data : undefined, error }));
    }
  }, [url]);

  useEffect(() => {
    if (!url) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const nextDelay = () => {
      const interval = intervalRef.current;
      return typeof interval === "function" ? interval(dataRef.current) : (interval ?? null);
    };

    const tick = async () => {
      if (cancelled) return;
      if (document.visibilityState === "visible") await load();
      const delay = nextDelay();
      if (!cancelled && delay) timer = setTimeout(tick, delay);
    };

    void tick();

    const onVisible = () => {
      if (document.visibilityState === "visible" && nextDelay()) {
        clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, load, options.restartKey]);

  const setData = useCallback(
    (value: T) => {
      dataRef.current = value;
      setState({ url, data: value, error: null });
    },
    [url],
  );

  const current = state.url === url;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : null,
    loading: url !== null && !current,
    reload: load,
    setData,
  };
}

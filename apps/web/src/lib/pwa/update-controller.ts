export type RegisterOptions = {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onOfflineReady?: () => void;
  onRegisteredSW?: (url: string, registration: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (error: unknown) => void;
};
/** The shape of `registerSW` from `virtual:pwa-register`, so tests can pass a fake. */
export type RegisterSW = (options?: RegisterOptions) => (reloadPage?: boolean) => Promise<void>;

export type UpdateState = { updateReady: boolean; offlineReady: boolean };

export const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Holds "a new version is waiting". Nothing here reloads the page: the waiting
 * worker only takes over when `applyUpdate` is called, and the UI calls that
 * from Home, never during a session.
 */
export function createUpdateController() {
  let state: UpdateState = { updateReady: false, offlineReady: false };
  let apply: ((reloadPage?: boolean) => Promise<void>) | null = null;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<UpdateState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  return {
    start(register: RegisterSW) {
      if (apply) return;
      apply = register({
        immediate: true,
        onNeedRefresh: () => set({ updateReady: true }),
        onOfflineReady: () => set({ offlineReady: true }),
        onRegisteredSW: (_url, registration) => {
          if (!registration) return;
          // Long-lived installed apps rarely navigate, so look for updates hourly.
          setInterval(() => {
            if (navigator.onLine) void registration.update().catch(() => {});
          }, UPDATE_CHECK_MS);
        },
        onRegisterError: (error) => console.error('Service worker registration failed', error),
      });
    },
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Activates the waiting worker and reloads this tab once it controls the page. */
    async applyUpdate() {
      await apply?.(true);
    },
  };
}

export const updates = createUpdateController();

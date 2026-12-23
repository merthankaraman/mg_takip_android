import { pollLocalNow } from './ismart';
import { runLocalCommandVerifications, runLocalAutomations, runLocalQueue } from './actions';
import { getLocalState, metaGet, metaSet } from './store';
import { getPollState } from './repo';
import { syncWidgetSnapshot } from './widget';

let timer: number | null = null;
let tickBusy = false;
let started = false;
let lastForegroundAt = 0;
let lastServerSyncAt = 0;

async function tick(forcePoll = false): Promise<void> {
  if (tickBusy) return;
  const state = getLocalState();
  if (!state.profile.ismart && state.profile.mode !== 'server' && !state.settings.demo) return;
  if (state.profile.ismart?.connecting) return;
  tickBusy = true;
  try {
    if (state.profile.mode === 'local') {
      runLocalAutomations(new Date());
      await runLocalQueue();
      await runLocalCommandVerifications();
      const now = Date.now();
      const vehicles = getLocalState().vehicles.filter((vehicle) => vehicle.active === 1);
      let refreshDue = false;
      for (const vehicle of vehicles) {
        const refreshAt = metaGet<number>(`refreshAfter.${vehicle.vin}`, 0);
        if (refreshAt > 0 && refreshAt <= now) {
          metaSet(`refreshAfter.${vehicle.vin}`, undefined);
          refreshDue = true;
        }
      }
      const due = vehicles.some((vehicle) => {
        const pollState = getPollState('local', vehicle.vin);
        if (!pollState.lastPollAt) return true;
        if (!pollState.nextPollAt) return true;
        return pollState.nextPollAt <= now;
      });
      if (forcePoll || due || refreshDue) {
        await pollLocalNow();
      }
    } else {
      if (state.profile.serverSyncedAt === null) return;
      const now = Date.now();
      if (forcePoll || now - lastServerSyncAt >= 20_000) {
        const { syncServerNow } = await import('./server-sync');
        lastServerSyncAt = now;
        await syncServerNow();
      }
    }
  } catch {
    // Errors are recorded on the profile/poll state by the callers; the
    // background tick keeps running and retries on the next interval.
  } finally {
    tickBusy = false;
    syncWidgetSnapshot();
  }
}

export async function syncNow(force = false): Promise<void> {
  await tick(force);
}

export async function setBackgroundPolling(enabled: boolean): Promise<void> {
  const plugin = window.Capacitor?.Plugins?.MgtBackground;
  if (!plugin) return;
  try {
    if (enabled) await plugin.start?.({ intervalMs: 60_000 });
    else await plugin.stop?.();
  } catch {
    // Background service is optional; foreground polling still works.
  }
}

export function startLocalEngine(): void {
  if (started) return;
  started = true;
  window.mgtBackgroundTick = () => {
    void tick(true);
  };
  timer = window.setInterval(() => {
    void tick(false);
  }, 1500);
  const onVisible = () => {
    if (document.visibilityState === 'visible') {
      const now = Date.now();
      if (now - lastForegroundAt > 3000) {
        lastForegroundAt = now;
        void tick(true);
      }
    }
  };
  const onOnline = () => {
    lastForegroundAt = Date.now();
    void tick(true);
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('focus', () => {
    const now = Date.now();
    if (now - lastForegroundAt > 3000) {
      lastForegroundAt = now;
      void tick(true);
    }
  });
}

export function stopLocalEngine(): void {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  started = false;
}

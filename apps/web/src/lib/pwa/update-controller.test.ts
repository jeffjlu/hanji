import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createUpdateController,
  UPDATE_CHECK_MS,
  type RegisterOptions,
  type RegisterSW,
} from './update-controller';

afterEach(() => vi.useRealTimers());

function setup() {
  const update = vi.fn(async () => {});
  let options: RegisterOptions = {};
  const register = vi.fn<RegisterSW>((o) => {
    options = o ?? {};
    return update;
  });
  const controller = createUpdateController();
  controller.start(register);
  return { controller, register, update, options: () => options };
}

describe('update controller', () => {
  it('registers once, however often it is started', () => {
    const { controller, register } = setup();
    controller.start(register);
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('reports a waiting version to subscribers, without reloading', () => {
    const { controller, update, options } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);

    options().onNeedRefresh?.();

    expect(controller.getState().updateReady).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled(); // only applyUpdate may activate it
  });

  it('keeps the same state object until something changes', () => {
    const { controller } = setup();
    expect(controller.getState()).toBe(controller.getState());
  });

  it('applies the update with a reload only when asked', async () => {
    const { controller, update } = setup();
    await controller.applyUpdate();
    expect(update).toHaveBeenCalledWith(true);
  });

  it('does nothing before start', async () => {
    await expect(createUpdateController().applyUpdate()).resolves.toBeUndefined();
  });

  it('stops notifying after unsubscribe', () => {
    const { controller, options } = setup();
    const listener = vi.fn();
    controller.subscribe(listener)();
    options().onOfflineReady?.();
    expect(listener).not.toHaveBeenCalled();
  });

  it('checks for a new version every hour while online', async () => {
    vi.useFakeTimers();
    const { options } = setup();
    const registration = { update: vi.fn(async () => {}) };
    options().onRegisteredSW?.('/sw.js', registration as unknown as ServiceWorkerRegistration);

    await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});

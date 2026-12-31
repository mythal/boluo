import { mock } from 'node:test';

const STEP_MS = 10;

export const installFakeClock = (): void => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
};

export const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Lets promises settle along the way, as they start the next timers. */
export const elapse = async (ms: number): Promise<void> => {
  await settle();
  for (let elapsed = 0; elapsed < ms; elapsed += STEP_MS) {
    mock.timers.tick(STEP_MS);
    await settle();
  }
};

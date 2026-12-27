export type Config = {
  appCheckEnforce: boolean;
  reportMinAccountAgeMs: number;
  usernameHoldMs: number;
  /** Show the sender and text in push notifications (false: just "New message"). */
  pushPreview: boolean;
  now: () => number;
};

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    appCheckEnforce: env.APP_CHECK_ENFORCE === 'true',
    reportMinAccountAgeMs: num(env.REPORT_MIN_ACCOUNT_AGE_HOURS, 0) * 3_600_000,
    pushPreview: env.PUSH_PREVIEW !== 'false',
    usernameHoldMs: num(env.USERNAME_HOLD_DAYS, 14) * 86_400_000,
    now: () => Date.now(),
  };
}
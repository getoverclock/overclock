import {
  type PreparedModel,
  quickResubmitRate,
  speedFit,
  type StoredAbility,
  stuckCurves,
} from '@/platforms/codeforces/analytics/skill-model';

/** Most recent ability points kept in storage. */
const STORED_TRAJECTORY_POINTS = 400;

/** The fitted model in the compact form other pages read from `STORAGE_KEYS.ability`. */
export function toStoredAbility(model: PreparedModel, savedAtMs: number): StoredAbility {
  const fit = speedFit(model);
  const speed = fit && {
    a: fit.a,
    b: fit.b,
    sigma: fit.sigma,
    n: fit.n,
    tags: Object.fromEntries(fit.tags.map((t) => [t.t, Math.log(t.f)])),
  };
  const traj = model.traj
    .slice(-STORED_TRAJECTORY_POINTS)
    .map((x) => [x.t, Math.round(x.theta), Math.round(x.sd)] as const);
  return {
    ...model.ability,
    speed,
    traj,
    stuck: stuckCurves(model),
    resubmitQuick: quickResubmitRate(model),
    at: savedAtMs,
  };
}

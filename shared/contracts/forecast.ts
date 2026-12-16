// Kiểu dữ liệu vào, ra của bộ dự báo (shared/forecast/engine.ts), dùng chung giao diện và máy chủ.

export type ModelKey = 'rw' | 'drift' | 'holt' | 'ar1' | 'ppp' | 'uip';
export type HorizonKind = 'month' | 'quarter' | 'year';

export interface ForecastInput {
  id: string; name: string; cur: string; dec: number; i: number; pi: number;
  usI?: number; usPi?: number;
  /** mốc ms theo phiên, cũ đến mới */
  dates: number[];
  vals: number[];
  years?: number;
}

export interface Band { lo80: number; hi80: number; lo95: number; hi95: number }
export interface ModelStat { rmse: number; mape: number; theil?: number }

export interface Horizon {
  k: string; t: number; kinds: HorizonKind[]; offs: Partial<Record<HorizonKind, number>>;
  h: number; date: string; label: string; rel: string; short: string; pick: boolean;
}

export interface HorizonResult extends Horizon, Band {
  w: Partial<Record<ModelKey, number>>;
  ens: number;
  models: Record<ModelKey, number>;
  stat: Partial<Record<ModelKey | 'ens', ModelStat | null>>;
  cov80: number | null; cov95: number | null; n: number;
}

export type PathPoint = { h: number; t: number; ens: number } & Band & Record<ModelKey, number>;
export interface DayPoint extends Band { t: number; h: number; wk: boolean; ens: number }

export interface ForecastResult {
  id: string; last: number; lastT: number; n: number; volYear: number;
  hz: HorizonResult[]; path: PathPoint[]; days: DayPoint[]; ms: number;
  assume: { i: number; pi: number; usI: number; usPi: number };
}

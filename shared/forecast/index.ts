// Mặt TypeScript của bộ dự báo: engine.js viết bằng JS thuần (chạy cả trong Web Worker và trên máy chủ),
// tệp này gắn kiểu cho các hàm, hằng mà giao diện và máy chủ dùng. Mọi chỗ khác import từ đây.
import * as E from './engine.js';
import type { ForecastInput, ForecastResult, Horizon, ModelKey } from '../contracts/forecast.js';

export type { ForecastInput, ForecastResult, Horizon, HorizonResult, ModelKey, PathPoint, DayPoint, Band, ModelStat } from '../contracts/forecast.js';

export interface ModelInfo { k: ModelKey; name: string; short: string; desc: string }

export const SPY: number = E.SPY;
export const US: { i: number; pi: number } = E.US;
export const Z80: number = E.Z80;
export const Z95: number = E.Z95;
export const MODELS = E.MODELS as ModelInfo[];
export const dmy = E.dmy as (t: number | Date) => string;
export const sessionsTo = E.sessionsTo as (a: number, b: number) => number;
export const addSessions = E.addSessions as (ms: number, h: number) => number;
export const calHorizons = E.calHorizons as unknown as (lastMs: number, years?: number) => Horizon[];
export const runForecast = E.runForecast as unknown as (input: ForecastInput) => ForecastResult;

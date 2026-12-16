// Bộ dự báo dùng chung giao diện (Web Worker) và máy chủ (tự chốt đầu tháng). Mọi chỗ khác import từ đây.
export { SPY, US, Z80, Z95, MODELS, dmy, sessionsTo, addSessions, calHorizons, runForecast, type ModelInfo } from './engine.js';
export type { ForecastInput, ForecastResult, Horizon, HorizonResult, ModelKey, PathPoint, DayPoint, Band, ModelStat } from '../contracts/forecast.js';

// Dữ liệu ban đầu giao diện tải một lần khi mở (GET bootstrap).
import type { Me } from './auth.js';
import type { HolidayRow, Market, RateKind, Source } from './catalog.js';
import type { GroupedRates } from './rates.js';
import type { SystemParams, Thresholds } from './settings.js';

export interface PlanVersionRow { id: number; market_id: string; year: number; v: number; eff: string; vals: (number | string)[]; buy: (number | string)[] | null; sell: (number | string)[] | null; base: number | string | null; name: string | null; note: string | null; by_name: string; draft: boolean; created_at: string }
export interface ForecastVersionRow { v: number; at: string; by_name: string; how: string; vals: Record<string, Record<string, number>> }
export interface AlertRow {
  id: number; market_id: string; kind: string; d: string | null; level: string; title: string; detail: string; action: string | null;
  open: boolean; created_at: string; closed_at: string | null; closed_note: string | null;
}
export interface RateEditRow {
  id: number; at: string; user_name: string; market_id: string; kind: RateKind; d: string;
  old_buy: number | null; old_sell: number | null; old_mid: number | null; new_buy: number | null; new_sell: number | null; new_mid: number | null; reason: string;
}
export interface ForecastRunRow { id: number; at: string; user_name: string; ms: number; scope: string; horizon: number }

export interface Bootstrap {
  /** null: đang xem không đăng nhập (giao diện dựng từ public/bootstrap) */
  me: Me | null;
  env: string;
  serverNow: string;
  today: string;
  start: string;
  loaded: { from: string; hasOlder: boolean };
  params: SystemParams;
  thr: Thresholds;
  markets: Market[];
  sources: Omit<Source, 'reader'>[];
  holidays: HolidayRow[];
  rates: GroupedRates;
  /** nến ngày trong phiên: thị trường -> ngày -> [mở, cao, thấp, đóng] */
  ohlc: Record<string, Record<string, number[]>>;
  plans: PlanVersionRow[];
  fcVersions: ForecastVersionRow[];
  alerts: AlertRow[];
  edits: RateEditRow[];
  runs: ForecastRunRow[];
  firstAuto: Record<string, string>;
  lastImport: string | null;
}

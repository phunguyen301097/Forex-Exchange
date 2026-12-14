import React from 'react';
import MarketHead, { useMarket } from './mhead.jsx';
import { ReportTab } from './biz.jsx';
import { ForecastTab } from './forecast.jsx';

// Trang Báo cáo, #bao-cao/<mã thị trường>.
export function ReportPage() {
  const m = useMarket();
  return <><MarketHead page="bao-cao" /><ReportTab m={m} /></>;
}

// Trang Dự báo, #du-bao/<mã thị trường>.
export function ForecastPage() {
  const m = useMarket();
  return <><MarketHead page="du-bao" /><ForecastTab m={m} /></>;
}

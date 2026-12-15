import React from 'react';
import MarketHead, { useMarket } from '../market/MarketHead.tsx';
import { ReportTab } from './ReportTab.tsx';

// Trang Báo cáo, #bao-cao/<mã thị trường>.

export function ReportPage() {
  const m = useMarket();
  return <><MarketHead page="bao-cao" /><ReportTab m={m} /></>;
}

import React from 'react';
import MarketHead, { useMarket } from '../market/MarketHead.tsx';
import { ForecastTab } from './ForecastTab.tsx';

// Trang Dự báo, #du-bao/<mã thị trường>.

export function ForecastPage() {
  const m = useMarket();
  return <><MarketHead page="du-bao" /><ForecastTab m={m} /></>;
}

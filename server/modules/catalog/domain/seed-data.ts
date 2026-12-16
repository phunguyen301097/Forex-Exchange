// Danh mục khởi tạo: 9 thị trường, nguồn đọc tỷ giá, ngày nghỉ lặp lại hằng năm.
// Chỉ dùng khi CSDL còn trống; sau đó Quản trị sửa trên giao diện.
export interface MarketSeed { id: string; ord: number; name: string; cur: string; dec: number; tz: string; i: number; pi: number; intra?: boolean; intra_note?: string; has_free?: boolean; rule: string }
export interface SourceSeed { id: string; market_id: string; kind: 'listed' | 'free'; name: string; url: string; lvl: string; reader: string; run_at: string; run_at2: string | null; lag: number; retry: number; gap: number; fallback: string; rule: string | null; opts?: Record<string, string | number> }
export interface HolidaySeed { md: string; markets: string[] | '*'; note: string }

export const MARKETS: MarketSeed[] = [
  { id: 'vn', ord: 1, name: 'Việt Nam', cur: 'VND', dec: 0, tz: 'Asia/Ho_Chi_Minh', i: 0.045, pi: 0.035, intra: true, intra_note: 'Vietcombank cập nhật nhiều lần trong ngày', rule: 'Mua = Mua chuyển khoản, Bán = Bán' },
  { id: 'la', ord: 2, name: 'Lào', cur: 'LAK', dec: 0, tz: 'Asia/Vientiane', i: 0.12, pi: 0.09, intra: true, intra_note: 'BCEL cập nhật nhiều lần trong ngày', has_free: true, rule: 'Mua = cột BILL, Bán = Sell Rates' },
  { id: 'pe', ord: 3, name: 'Peru', cur: 'PEN', dec: 3, tz: 'America/Lima', i: 0.045, pi: 0.025, rule: 'Một giá mua, một giá bán' },
  { id: 'bi', ord: 4, name: 'Burundi', cur: 'BIF', dec: 1, tz: 'Africa/Bujumbura', i: 0.12, pi: 0.2, has_free: true, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'tz', ord: 5, name: 'Tanzania', cur: 'TZS', dec: 0, tz: 'Africa/Dar_es_Salaam', i: 0.06, pi: 0.04, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'ht', ord: 6, name: 'Haiti', cur: 'HTG', dec: 2, tz: 'America/Port-au-Prince', i: 0.1, pi: 0.25, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'mz', ord: 7, name: 'Mozambique', cur: 'MZN', dec: 2, tz: 'Africa/Maputo', i: 0.1, pi: 0.04, intra: true, intra_note: 'Banco de Moçambique công bố giá tham chiếu nhiều lần mỗi ngày', has_free: true, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'mm', ord: 8, name: 'Myanmar', cur: 'MMK', dec: 0, tz: 'Asia/Yangon', i: 0.1, pi: 0.2, has_free: true, rule: 'Mua = TB × 99,7%, Bán = TB × 100,3%' },
  { id: 'do', ord: 9, name: 'CH Dominica', cur: 'DOP', dec: 2, tz: 'America/Santo_Domingo', i: 0.06, pi: 0.04, rule: 'Chờ P.ĐTTC chốt' },
];

const S = (id: string, market_id: string, kind: 'listed' | 'free', name: string, url: string, lvl: string, reader: string, run_at: string, extra: Partial<SourceSeed> = {}): SourceSeed => ({ id, market_id, kind, name, url, lvl, reader, run_at, run_at2: null, lag: 0, retry: 3, gap: 10, fallback: 'Nhập tay hằng ngày', rule: null, ...extra });
export const SOURCES: SourceSeed[] = [
  S('vn', 'vn', 'listed', 'Vietcombank', 'vietcombank.com.vn', 'API', 'vcb', '16:00', { run_at2: '18:00',  rule: 'Mua = Mua chuyển khoản, Bán = Bán' }),
  S('la', 'la', 'listed', 'BCEL', 'bcel.com.la', 'Đọc trang web', 'bcel', '16:30', { run_at2: '18:30', rule: 'Dòng USD 50-100: Mua = cột BILL, Bán = Sell Rates', opts: { row: '50-100', buyCol: 'BILL' } }),
  S('pe', 'pe', 'listed', 'SUNAT', 'sunat.gob.pe', 'Đọc trang web', 'sunat', '09:00', { run_at2: '12:00', lag: 1, rule: 'Số công bố ngày n+1 dùng cho ngày n' }),
  S('bi', 'bi', 'listed', 'BRB', 'brb.bi', 'Đọc trang web', 'brb', '15:00', { run_at2: '17:00' }),
  S('tz', 'tz', 'listed', 'NMB', 'nmbbank.co.tz', 'Đọc trang web', 'nmb', '15:00', { run_at2: '17:00',  rule: 'Giá chuyển khoản (non cash)' }),
  S('ht', 'ht', 'listed', 'Unibank', 'brh.ht', 'Đọc trang web', 'brh_unibank', '09:30', { run_at2: '13:00', rule: 'Giá Unibank niêm yết, đọc từ bảng "Taux affichés par les banques" của BRH' }),
  S('mz', 'mz', 'listed', 'Banco de Moçambique', 'bancomoc.mz', 'API', 'bancomoc', '12:45', { run_at2: '15:45' }),
  S('mm', 'mm', 'listed', 'NH Trung ương Myanmar', 'forex.cbm.gov.mm', 'API', 'cbm', '16:15', { run_at2: '18:00', rule: 'Giá CBM là trung bình; Mua = TB × 99,7%, Bán = TB × 100,3%', opts: { buyPct: 99.7, sellPct: 100.3 } }),
  S('do', 'do', 'listed', 'Banco Central RD', 'bancentral.gov.do', 'Đọc trang web', 'bcrd', '17:00', { run_at2: '19:00' }),
  S('la-f', 'la', 'free', 'Binance P2P', 'p2p.binance.com', 'API', 'binance', '10:00', { fallback: 'Nhập tay', rule: 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT', opts: { rows: 10 } }),
  S('bi-f', 'bi', 'free', 'Binance P2P', 'p2p.binance.com', 'API', 'binance', '10:00', { fallback: 'Nhập tay', rule: 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT', opts: { rows: 10 } }),
  S('mz-f', 'mz', 'free', 'Binance P2P', 'p2p.binance.com', 'API', 'binance', '10:00', { fallback: 'Nhập tay', rule: 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT', opts: { rows: 10 } }),
  S('mm-f', 'mm', 'free', 'Nhập tay', 'myanmarmarketprice.com', 'Nhập tay', 'manual', '16:00', { fallback: 'Nhập tay', rule: 'Chờ khảo sát nguồn, tạm nhập tay' }),
];

export const HOLIDAYS: HolidaySeed[] = [
  { md: '01-01', markets: '*', note: 'Năm mới' },
  { md: '12-02', markets: ['la'], note: 'Quốc khánh Lào' },
  { md: '12-09', markets: ['tz'], note: 'Ngày độc lập Tanzania' },
  { md: '12-25', markets: ['pe', 'bi', 'tz', 'ht', 'mz', 'do'], note: 'Giáng sinh' },
];

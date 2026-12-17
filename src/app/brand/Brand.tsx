import logoLight from './viettel-global.png';
import logoDark from './viettel-global-dark.png';

/** Màu đỏ thương hiệu Viettel: chỉ dùng làm điểm nhấn nhỏ (logo, viền đầu trang, mục menu đang chọn, nút thu gọn menu).
 *  Không dùng cho số liệu: số tăng đã có màu đỏ riêng (UP trong kit.tsx). */
export const BRAND_RED = '#ee0033';
export const BRAND_RED_DARK = '#ff4d6d'; // sáng hơn một chút để đọc rõ trên nền tối
export const APP_NAME = 'Forex Exchange';

/** Logo Viettel Global; nền tối dùng bản chữ "global" màu sáng. */
export function Logo({ dark, height = 30 }: { dark: boolean; height?: number }) {
  return <img src={dark ? logoDark : logoLight} alt="Viettel Global" height={height} style={{ display: 'block', height, width: 'auto' }} />;
}

/** Khối thương hiệu ở đầu menu trái: logo, dưới là tên hệ thống nhỏ. Thu gọn thì chỉ còn logo nhỏ. */
export function Brand({ dark, small, sub }: { dark: boolean; small: boolean; sub?: string }) {
  if (small) return <div style={{ padding: '18px 0 14px', display: 'flex', justifyContent: 'center' }}><Logo dark={dark} height={22} /></div>;
  return (
    <div style={{ padding: '18px 20px 14px' }}>
      <Logo dark={dark} height={34} />
      <div style={{ marginTop: 6, fontSize: 12, fontWeight: 600, letterSpacing: .4, color: dark ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.55)' }}>
        {APP_NAME}{sub ? <span style={{ fontWeight: 400 }}>{' · ' + sub}</span> : null}
      </div>
    </div>
  );
}

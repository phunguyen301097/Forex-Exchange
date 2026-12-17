// Vai trò và ma trận quyền (TN15) dùng chung cho máy chủ (kiểm tra trên từng API) và giao diện (chỉ ẩn/khoá nút).
export const ROLES = { viewer: 'Người xem', cv: 'Chuyên viên P.ĐTTC', admin: 'Quản trị P.KTCN' } as const;
export type Role = keyof typeof ROLES;
export const isRole = (v: unknown): v is Role => typeof v === 'string' && Object.hasOwn(ROLES, v);

export const PERMS = {
  view: ['viewer', 'cv', 'admin'],
  export: ['viewer', 'cv', 'admin'],
  // Quản trị là quyền cao nhất: làm được mọi việc của Chuyên viên (victor chốt 17/12/2026).
  editRates: ['cv', 'admin'], // nhập tay (thêm số, nhập bù), đóng cảnh báo
  plan: ['cv', 'admin'], // tạo và ban hành kế hoạch
  forecast: ['cv', 'admin'], // chạy dự báo, chốt kế hoạch dự báo
  manageData: ['admin'], // quản lý dữ liệu tỷ giá: sửa, xoá, khôi phục, sửa hàng loạt, hoàn tác lần nạp
  config: ['admin'], // nguồn, lịch chạy, ngưỡng, tham số
  users: ['admin'],
  audit: ['admin'], // xem nhật ký, nạp dữ liệu lịch sử, xem bot
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMS;
export const can = (role: Role | null | undefined, perm: Permission) => !!role && (PERMS[perm] as readonly Role[]).includes(role);

/** Người đang đăng nhập (trả về từ auth/login, auth/me, bootstrap). */
export interface Me {
  id: number;
  name: string;
  email: string;
  unit: string;
  role: Role;
  mustChange?: boolean;
}

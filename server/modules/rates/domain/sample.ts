// Tham số sinh dữ liệu mẫu cho môi trường thử (dev, uat): không dùng cho số thật.
// Mức neo và độ biến động giả định của từng thị trường (chỉ dùng sinh số mẫu)
export const ANCHOR: Record<string, { rate: number; sp: number; g: number; vol: number; free?: number }> = {
  vn: { rate: 26215, sp: 240, g: 0.025, vol: 0.0018 }, la: { rate: 21650, sp: 140, g: 0.07, vol: 0.0025, free: 22480 },
  pe: { rate: 3.7465, sp: 0.009, g: 0, vol: 0.003 }, bi: { rate: 2978.5, sp: 12, g: 0.07, vol: 0.0015, free: 7380 },
  tz: { rate: 2452, sp: 50, g: 0.04, vol: 0.0025 }, ht: { rate: 131.2, sp: 3.5, g: 0.06, vol: 0.0025 },
  mz: { rate: 63.92, sp: 0.64, g: 0.03, vol: 0.001, free: 68.9 }, mm: { rate: 2100, sp: 0, g: 0.08, vol: 0.0004, free: 4420 },
  do: { rate: 63.55, sp: 0.6, g: 0.045, vol: 0.002 },
};
export function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }


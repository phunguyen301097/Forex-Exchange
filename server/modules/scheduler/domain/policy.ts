// Quy tắc lịch chạy (thuần).
/** Bot tin tức đến hạn khi đã qua chu kỳ botMinutes kể từ lần chạy trước (cho phép sớm nửa phút vì lịch ngoài gọi lệch giây). */
export const newsDue = (minutesSinceRun: number, botMinutes: number) => minutesSinceRun >= botMinutes - 0.5;
/** Chạy bù khi có người mở ứng dụng: lần chạy bot tỷ giá gần nhất đã quá 1,5 chu kỳ. */
export const tickStale = (minutesSinceRun: number, tickMinutes: number) => minutesSinceRun >= tickMinutes * 1.5;

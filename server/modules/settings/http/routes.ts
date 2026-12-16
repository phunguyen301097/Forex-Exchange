import { route } from '../../../kernel/http/router.js';
import type { SettingsCommands } from '../application/commands.js';

// Thân yêu cầu kiểm tra bằng schema zod ParamsPatch, ThresholdsPatch trong domain/policies.ts (giới hạn từng khoá).
export const settingsRoutes = (s: SettingsCommands) => [
  route('PUT', 'admin/settings/params', 'config', ({ user, body, ip }) => s.updateParams(user, body, ip)),
  route('PUT', 'admin/settings/thr', 'config', ({ user, body, ip }) => s.updateThresholds(user, body, ip)),
];

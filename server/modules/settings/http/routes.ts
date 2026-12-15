import { route } from '../../../kernel/http/router.js';
import type { SettingsService } from '../application/settings.service.js';

export const settingsRoutes = (s: SettingsService) => [
  route('PUT', 'admin/settings/params', 'config', ({ user, body, ip }) => s.updateParams(user, body, ip)),
  route('PUT', 'admin/settings/thr', 'config', ({ user, body, ip }) => s.updateThresholds(user, body, ip)),
];

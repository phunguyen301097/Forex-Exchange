import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { CloseAlertInput, idParam } from '../../../../shared/contracts/inputs.js';
import type { AlertCommands } from '../application/commands.js';

export const alertRoutes = (c: AlertCommands) => [
  route('POST', 'alerts/:id/close', 'editRates', ({ user, params, body, ip }) => c.close(user, parse(idParam, params.id), parse(CloseAlertInput, body).note, ip)),
];

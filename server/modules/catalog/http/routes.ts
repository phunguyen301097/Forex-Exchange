import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { AddHolidayInput, idParam } from '../../../../shared/contracts/inputs.js';
import type { HolidayCommands } from '../application/commands.js';

export const catalogRoutes = (c: HolidayCommands) => [
  route('POST', 'admin/holidays', 'config', ({ user, body, ip }) => c.add(user, parse(AddHolidayInput, body), ip)),
  route('DELETE', 'admin/holidays/:id', 'config', ({ user, params, ip }) => c.remove(user, parse(idParam, params.id), ip)),
];

import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { AddHolidayInput, CreateMarketInput, UpdateMarketInput, idParam } from '../../../../shared/contracts/inputs.js';
import type { MarketCommands } from '../application/market-commands.js';
import type { HolidayCommands } from '../application/commands.js';

export const catalogRoutes = (c: HolidayCommands, mk: MarketCommands) => [
  route('GET', 'admin/markets', 'config', () => mk.list()),
  route('POST', 'admin/markets', 'config', ({ user, body, ip }) => mk.create(user, parse(CreateMarketInput, body), ip)),
  route('PUT', 'admin/markets/:id', 'config', ({ user, params, body, ip }) => mk.update(user, String(params.id), parse(UpdateMarketInput, body), ip)),
  route('DELETE', 'admin/markets/:id', 'config', ({ user, params, ip }) => mk.remove(user, String(params.id), ip)),
  route('POST', 'admin/holidays', 'config', ({ user, body, ip }) => c.add(user, parse(AddHolidayInput, body), ip)),
  route('DELETE', 'admin/holidays/:id', 'config', ({ user, params, ip }) => c.remove(user, parse(idParam, params.id), ip)),
];

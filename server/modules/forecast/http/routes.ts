import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { LockForecastInput, ForecastRunInput } from '../../../../shared/contracts/inputs.js';
import type { ForecastCommands } from '../application/commands.js';

export const forecastRoutes = (c: ForecastCommands) => [
  route('POST', 'forecast/lock', 'forecast', ({ user, body, ip }) => c.lock(user, parse(LockForecastInput, body), ip)),
  route('POST', 'forecast/runs', 'forecast', ({ user, body, ip }) => c.logRun(user, parse(ForecastRunInput, body), ip)),
];

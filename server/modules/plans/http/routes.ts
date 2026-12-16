import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { CreatePlanInput, ImportPlanInput, idParam } from '../../../../shared/contracts/inputs.js';
import type { PlanCommands } from '../application/commands.js';

export const planRoutes = (c: PlanCommands) => [
  route('POST', 'plans', 'plan', ({ user, body, ip }) => c.create(user, parse(CreatePlanInput, body), ip)),
  route('POST', 'plans/import', 'plan', ({ user, body, ip }) => c.importMany(user, parse(ImportPlanInput, body), ip)),
  route('POST', 'plans/:id/publish', 'plan', ({ user, params, ip }) => c.publish(user, parse(idParam, params.id), ip)),
];

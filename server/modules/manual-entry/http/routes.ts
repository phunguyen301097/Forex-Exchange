import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { ManualEntryInput, ParallelEntryInput } from '../../../../shared/contracts/inputs.js';
import type { ManualEntryCommands } from '../application/commands.js';
import type { ManualEntryQueries } from '../application/queries.js';

export const manualEntryRoutes = (c: ManualEntryCommands, q: ManualEntryQueries) => [
  route('POST', 'rates/manual', 'editRates', ({ user, body, ip }) => c.manual(user, parse(ManualEntryInput, body), ip)),
  route('GET', 'rates/edits', 'view', () => q.edits()),
  route('GET', 'parallel', 'view', () => q.parallel()),
  route('POST', 'parallel', 'editRates', ({ user, body, ip }) => c.parallelEntry(user, parse(ParallelEntryInput, body), ip)),
];

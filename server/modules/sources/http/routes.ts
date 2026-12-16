import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { UpdateSourceInput, BotResultsQuery } from '../../../../shared/contracts/inputs.js';
import type { SourceCommands } from '../application/commands.js';
import type { SourceQueries } from '../application/queries.js';

export const sourceRoutes = (c: SourceCommands, q: SourceQueries) => [
  route('GET', 'admin/sources', 'config', () => q.list()),
  route('GET', 'admin/readers', 'config', async () => q.readers()),
  route('PUT', 'admin/sources/:id', 'config', ({ user, params, body, ip }) => c.update(user, params.id, parse(UpdateSourceInput, body), ip)),
  route('GET', 'admin/bot/results', 'audit', ({ query }) => { const { days, source } = parse(BotResultsQuery, query); return q.results(days, source); }),
];

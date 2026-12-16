import { route, type Req } from '../../../kernel/http/router.js';
import type { Executor } from '../../../kernel/db/database.js';
import { parse } from '../../../kernel/validation.js';
import { RunBotInput } from '../../../../shared/contracts/inputs.js';
import type { SchedulerCommands } from '../application/commands.js';
import { checkCronSecret } from '../infrastructure/cron-secret.js';
import { dbAlive } from '../infrastructure/health.repository.js';

export function schedulerRoutes(c: SchedulerCommands, db: Executor) {
  // Gọi từ lịch ngoài (GitHub Actions…) với khoá CRON_SECRET
  const cronTick = async ({ req }: { req: Req }) => {
    checkCronSecret(req);
    const r = await c.tick({ trigger: 'cron' });
    return { ok: true, ...r };
  };
  return [
    route('GET', 'cron/tick', 'cron', cronTick),
    route('POST', 'cron/tick', 'cron', cronTick),
    route('GET', 'health', 'public', async () => ({ ok: true, db: await dbAlive(db) })),
    route('POST', 'admin/bot/run', 'config', ({ user, body, ip }) => c.runNow(user, parse(RunBotInput, body), ip)),
  ];
}

import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import type { Role } from '../../../../shared/contracts/auth.js';
import type { UserRecord } from '../domain/user.js';

export class UserRepository {
  constructor(private readonly db: Executor) {}

  byEmailForLogin(email: string) {
    return one<UserRecord & { locked: boolean }>(this.db, `select *, (locked_until is not null and locked_until > now()) as locked from app_user where email = $1`, [email]);
  }
  byId(id: number) { return one<UserRecord>(this.db, 'select * from app_user where id = $1', [id]); }
  emailExists(email: string) { return one(this.db, 'select 1 as x from app_user where email = $1', [email]).then(Boolean); }
  passwordHash(id: number) { return one<{ pw_hash: string | null }>(this.db, 'select pw_hash from app_user where id = $1', [id]); }

  async recordFailedLogin(id: number, failedCount: number, lock: boolean, lockMinutes: number) {
    await this.db.query(`update app_user set failed_count = $2, locked_until = case when $3 then now() + ($4 || ' minutes')::interval else null end where id = $1`, [id, failedCount, lock, String(lockMinutes)]);
  }
  async recordLogin(id: number) {
    await this.db.query(`update app_user set failed_count = 0, locked_until = null, last_login = now() where id = $1`, [id]);
  }
  async setPassword(id: number, hash: string) {
    await this.db.query(`update app_user set pw_hash = $2, must_change = false where id = $1`, [id, hash]);
  }
  async resetPassword(id: number, hash: string) {
    await this.db.query(`update app_user set pw_hash = $2, must_change = true, failed_count = 0, locked_until = null where id = $1`, [id, hash]);
  }
  async insert(u: { email: string; name: string; unit: string; role: Role; pwHash: string }) {
    return (await one<{ id: number }>(this.db, `insert into app_user(email, name, unit, role, pw_hash, must_change) values ($1,$2,$3,$4,$5,true) returning id`, [u.email, u.name, u.unit, u.role, u.pwHash]))!;
  }
  async update(id: number, v: { role: Role; active: boolean; name: string; unit: string; unlock: boolean }, ex: Executor = this.db) {
    await ex.query(`update app_user set role=$2, active=$3, name=$4, unit=$5, locked_until = case when $6 then null else locked_until end where id=$1`, [id, v.role, v.active, v.name, v.unit, v.unlock]);
  }
  list() {
    return this.db.query(`select id, email, name, unit, role, active, must_change, last_login, created_at, (locked_until is not null and locked_until > now()) as locked from app_user order by active desc, role, name`);
  }
  async activeIds() { return (await this.db.query<{ id: number }>(`select id from app_user where active`)).map(r => r.id); }
  async countActiveAdmins(exceptId: number) {
    return (await one<{ n: number }>(this.db, `select count(*)::int as n from app_user where role = 'admin' and active and id <> $1`, [exceptId]))!.n;
  }
  hasAdmin() { return one(this.db, `select 1 as x from app_user where role = 'admin' limit 1`).then(Boolean); }
  async insertAdmin(email: string, name: string, unit: string, pwHash: string) {
    await this.db.query(`insert into app_user(email, name, unit, role, pw_hash, must_change) values ($1, $2, $3, 'admin', $4, true) on conflict (email) do nothing`, [email, name, unit, pwHash]);
  }
}

export class SessionRepository {
  constructor(private readonly db: Executor) {}

  async create(tokenHash: string, userId: number, hours: number, ip: string | null, ua: string) {
    await this.db.query(`insert into user_session(token_hash, user_id, expires_at, ip, ua) values ($1, $2, now() + ($3 || ' hours')::interval, $4, $5)`, [tokenHash, userId, String(hours), ip, ua]);
    await this.db.query(`delete from user_session where expires_at < now()`);
  }
  userByToken(tokenHash: string) {
    return one<CurrentUser>(this.db, `select u.id, u.email, u.name, u.unit, u.role, u.must_change, u.active, s.token_hash
      from user_session s join app_user u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()`, [tokenHash]);
  }
  async delete(tokenHash: string) { await this.db.query('delete from user_session where token_hash = $1', [tokenHash]); }
  async deleteOthers(userId: number, keepTokenHash: string) {
    await this.db.query(`delete from user_session where user_id = $1 and token_hash <> $2`, [userId, keepTokenHash]);
  }
  async deleteAll(userId: number, ex: Executor = this.db) { await ex.query(`delete from user_session where user_id = $1`, [userId]); }
}

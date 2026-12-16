// Sự kiện của module người dùng và đăng nhập.
import type { AuditEntry } from '../../../kernel/audit.js';

export interface LoginSucceeded { type: 'LoginSucceeded'; userId: number; audit: AuditEntry }
/** reason: unknown (không có email), inactive (tài khoản khoá), password (sai mật khẩu). */
export interface LoginFailed { type: 'LoginFailed'; reason: 'unknown' | 'inactive' | 'password'; audit: AuditEntry }
export interface LoggedOut { type: 'LoggedOut'; userId: number; audit: AuditEntry }
export interface PasswordChanged { type: 'PasswordChanged'; userId: number; audit: AuditEntry }
export interface UserCreated { type: 'UserCreated'; userId: number; audit: AuditEntry }
/** Một lần sửa có thể gồm nhiều thay đổi (vai trò, khoá/mở, thông tin, mở khoá đăng nhập): mỗi thay đổi một dòng nhật ký. */
export interface UserUpdated { type: 'UserUpdated'; userId: number; audit: AuditEntry[] }
export interface PasswordReset { type: 'PasswordReset'; userId: number; audit: AuditEntry }
export type IdentityEvent = LoginSucceeded | LoginFailed | LoggedOut | PasswordChanged | UserCreated | UserUpdated | PasswordReset;

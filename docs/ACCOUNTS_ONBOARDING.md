# Accounts, Authentication & Onboarding

This document describes how Admin, Teacher and Parent accounts are created, secured, activated and recovered. It reflects the implemented code, not a planned design.

## Security decisions

| Decision | Implementation |
| --- | --- |
| No public Signup | There is no `/signup` page and no self-registration endpoint. Users cannot select or escalate roles. |
| First Admin | Created only by the seed/bootstrap command (`npm run seed`) with an explicitly configured strong password. There is no default production Admin password. |
| Provisioned accounts | Admin creates a real `User` plus a `Teacher`/`Parent` profile. Passwords are hashed with bcrypt (cost 12), never stored in plain text. |
| Temporary passwords | Every provisioned account has `mustChangePassword=true`. Until changed, the server permits only `/api/auth/me`, `/api/auth/change-password` and `/api/auth/logout`; all other API calls return `403 Password change required before continuing`. |
| Session invalidation | `tokenVersion` is incremented on password change, Admin reset and logout. Previously issued JWTs are rejected by `protect`. The change-password response returns a fresh JWT so the user stays signed in. |
| Remember-me | A checkbox on `/login` selects `localStorage` (remembered) vs `sessionStorage` (this browser session only). It changes persistence only; the server verifies the JWT on every request. |
| Credential delivery | No email/SMS is sent. The UI displays "No email or SMS is sent by this system" and credentials must be delivered out-of-band by the Admin. |
| Parent visibility | Parents see only students with an active `StudentGuardian` link created by an Admin. Admission numbers cannot be used to claim children. |
| Profile status sync | Activating/deactivating a `User` through account management also updates the linked Teacher/Parent profile `isActive` flag. |
| Audit trail | Login, logout, creation, updates, activation changes, resets and guardian link changes are written to `AuditLog` and viewable by Admins. |

## 1. Bootstrap the first Admin

Set these in `server/.env` (or in the environment):

```powershell
# PowerShell example — use your own strong values
$env:SEED_ADMIN_EMAIL = "admin@your-madrasa.example"
$env:SEED_ADMIN_PASSWORD = 'REPLACE_WITH_STRONG_PASSWORD'
npm run seed
```

Password rule for seed credentials: at least 12 characters with lowercase, uppercase, a digit and a symbol. Placeholder/example values are rejected and passwords are never printed.

Behaviour:
- `npm run seed` ensures the Admin account exists and is idempotent.
- `SEED_DEMO_DATA` defaults to `true` outside production and `false` in production. In production it can only be enabled explicitly together with a strong `SEED_DEMO_PASSWORD`.
- With demo data off, **only** the Admin is ensured — no demo teacher/parent accounts are created.

Relevant variables (see [Environment Variables](ENVIRONMENT_VARIABLES.md)): `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`, `SEED_DEMO_DATA`, `SEED_DEMO_PASSWORD`, `CORS_ORIGINS`.

## 2. Sign in and change the temporary password

Pages and files:
- `/login` — `client/src/pages/Login.jsx`
- `/change-password` — `client/src/pages/ChangePassword.jsx`
- Route guard — `client/src/components/ProtectedRoute.jsx`
- Auth state/session — `client/src/context/AuthContext.jsx`, `client/src/utils/authStorage.js`

Login page behaviour:
- Branding/hero panel, email and password fields, show/hide password toggle, "Remember me on this device" checkbox.
- Inline field errors plus an inline form error; network errors, invalid credentials and deactivated accounts are handled explicitly; submit button shows a loading state.
- The exact visible message: **"Don't have an account? Please contact your Madrasa administrator."**
- English/Urdu toggle with RTL layout in Urdu; responsive on small screens.

Flow:
1. User signs in at `/login` with their Admin-assigned credentials.
2. If `user.mustChangePassword` is true, the app navigates to `/change-password` instead of the role dashboard.
3. The user enters the current (temporary) password, a new password (at least 12 characters with uppercase and lowercase letters, a number, and a symbol; common passwords are rejected) and confirmation.
4. On success the server clears `mustChangePassword`, invalidates the old token, returns a fresh token, and the app navigates to `/admin`, `/teacher` or `/parent`.

Directly visiting a dashboard with a temporary password redirects back to `/change-password`; the same rule is enforced server-side, so bypassing the UI is not possible.

## 3. Admin account management

Pages:
- `/admin/users` — all accounts: create, edit, activate/deactivate, reset password, view history.
- `/admin/teachers` — create teacher account + profile, edit, deactivate, examiner flag, reset password, "Manage classes" shortcut to `/admin/classes`.
- `/admin/parents` — create parent account + profile, edit, deactivate/activate, reset password, link/unlink children.
- `/admin/classes` — assign teachers and enrol students; teacher access is controlled by class assignments.

Actions and endpoints:

| Action | Endpoint |
| --- | --- |
| List / filter users | `GET /api/users` (`role`, `search`, `isActive`, `page`, `limit`) |
| Create user | `POST /api/users` |
| Edit / activate / deactivate user | `PATCH /api/users/:id` |
| Deactivate user | `DELETE /api/users/:id` |
| Admin password reset | `POST /api/users/:id/reset-password` with `{ "password": "..." }` |
| Account history | `GET /api/users/:id/audit` |
| Create teacher account | `POST /api/teachers` |
| Deactivate teacher | `DELETE /api/teachers/:id` |
| Create parent account | `POST /api/parents` |
| Deactivate parent | `DELETE /api/parents/:id` |
| Link / unlink child | `POST /api/parents/:id/link`, `DELETE /api/parents/:id/link/:studentId` |
| Assign teachers to class | `POST /api/classes/:id/teachers` |

Reset rules: the Admin supplies a new temporary password; validation enforces the password policy; `mustChangePassword` is set to true, `tokenVersion` is incremented (all existing sessions stop working), and an audit entry is written. The response never contains a password. The user must change it at the next login. Admins cannot deactivate their own account or remove their own admin role.

## 4. Role routing and backend RBAC

| Role | Landing page | Representative API access |
| --- | --- | --- |
| admin | `/admin` | All management endpoints, account audit/history |
| teacher | `/teacher` | `/api/teachers`, scoped students/attendance/reports/para; examiner result submission only for assigned tests |
| parent | `/parent` | `/api/parents/me/children`, `/api/parents/me/report/:id` (linked children only) |

`ProtectedRoute` guards client pages by role and forces `/change-password` for temporary passwords. Backend routes use `protect` + `authorize(...roles)` and row-level scopes in `server/src/utils/scope.js`, so client-side routing is not the only barrier.

## 5. Verification commands

```bash
npm test                                          # full server suite
npm test -w server -- tests/onboarding.test.js    # focused onboarding/security suite
npm run build                                     # client production build
```

`server/tests/onboarding.test.js` covers: seed gating/no default password, login validation, bcrypt hashing, forced first change with server-side block, token invalidation after change/reset/logout, parent linking and row-level access, in-app notification creation, profile status sync, and admin-only account history.

## 6. Intentionally not implemented

- Public Signup/self-registration and user-selectable roles.
- Invitation-token or email-link registration/activation.
- Email or SMS password recovery, and any simulated delivery claim. Notifications are in-app records only.
- Admission-number-only parent claiming; a parent must be explicitly linked by an Admin.
- A configured `lint` script (validation is `npm test` and `npm run build`).

# 0002: Authentication

**Status:** Accepted for Phase 1, 2026-12-24

| Decision | Reason |
|---|---|
| Opaque refresh tokens, not JWTs | They must be looked up to be revoked anyway, so a signature adds nothing. This removes the brief's `JWT_REFRESH_SECRET`. |
| Database check on every signed-in request | Sign-out, suspension and removal must apply at once. It costs one indexed query. |
| Tenant chosen by header, not stored in the token | A user can belong to several businesses, and role changes apply without a new token. |
| Account email over SMTP | Avoids tying the code to one provider. `MailSender` is the boundary if an API is needed later. |
| `SameSite=Strict` cookie | Strong CSRF protection. It requires the web app and API to share a parent domain. |

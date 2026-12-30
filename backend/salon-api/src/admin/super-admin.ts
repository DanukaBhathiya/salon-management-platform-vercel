import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/** Only someone with database access can do this. There is deliberately no HTTP endpoint for it. */
export async function setSuperAdmin(connectionString: string, email: string, grant: boolean): Promise<void> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email: email.trim().toLowerCase() } });
      if (!user) throw new Error('No account has this email address. Register in the web app first.');
      if (grant && !user.emailVerifiedAt) throw new Error('Confirm the email address of this account first.');
      await tx.user.update({ where: { id: user.id }, data: { platformRole: grant ? 'SUPER_ADMIN' : null } });
      await tx.auditLog.create({
        data: { action: grant ? 'platform.super_admin_granted' : 'platform.super_admin_revoked', targetType: 'user', targetId: user.id },
      });
    });
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.main) {
  const envFile = '../../.env';
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const [action, email] = process.argv.slice(2);
  if (!process.env.DATABASE_URL || !email || (action !== 'grant' && action !== 'revoke')) {
    throw new Error('Set DATABASE_URL, then use: node dist/admin/super-admin.js grant|revoke <email>');
  }
  await setSuperAdmin(process.env.DATABASE_URL, email, action === 'grant');
  console.log('Done.');
}

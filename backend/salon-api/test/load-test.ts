/**
 * Measures the API with a realistic amount of data, and checks that a busy moment cannot double book.
 * Adds data, so it runs only against a local database. See docs/RUNBOOK.md.
 *
 *   TRUST_PROXY_HOPS=1 docker compose --profile app up --build -d --wait
 *   npm run test:load
 */
import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';

const API = `${process.env.LOAD_API_URL ?? 'http://localhost:3000'}/api/v1`;
const DATABASE = process.env.LOAD_DATABASE_URL ?? 'postgresql://salon:salon_local_only@localhost:5434/salon';
for (const url of [API, DATABASE]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw new Error('This test fills the database, so it only runs locally.');
}
const TENANTS = Number(process.env.LOAD_TENANTS ?? 200);
/** For the salon under test. The others get a fortieth each. */
const APPOINTMENTS = Number(process.env.LOAD_APPOINTMENTS ?? 20_000);
const SECONDS = Number(process.env.LOAD_SECONDS ?? 4);
const USERS = Number(process.env.LOAD_USERS ?? 20);
/** Slowest acceptable time in milliseconds for 95% of requests. */
const LIMIT_MS = Number(process.env.LOAD_LIMIT_MS ?? 500);
const DAY_MS = 86_400_000;
const localDate = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 + days * DAY_MS).toISOString().slice(0, 10);

const db = new pg.Client({ connectionString: DATABASE });
await db.connect();
let token = '';
let tenantId = '';

/** A different address each time, so that the rate limits see many visitors. */
const address = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
async function send(method: string, path: string, body?: unknown, signedIn = true): Promise<{ status: number; data: unknown }> {
  const response = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': address(),
      ...(signedIn && token ? { Authorization: `Bearer ${token}`, ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: ((await response.json()) as { data?: unknown }).data };
}
async function must<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { status, data } = await send(method, path, body);
  if (status >= 300) throw new Error(`${method} ${path} answered ${status}`);
  return data as T;
}
const create = async (path: string, body: object) => (await must<{ id: string }>('POST', path, body)).id;

// ---- One salon, made through the API
const email = `load-${randomUUID()}@salon.test`;
const account = await must<{ accessToken: string }>('POST', '/auth/register', { email, password: randomUUID(), fullName: 'Load Test' });
token = account.accessToken;
await db.query('UPDATE users SET email_verified_at = now() WHERE email = $1', [email]);
tenantId = await create('/tenants', { name: `Load ${email.slice(5, 13)}` });
await db.query(`UPDATE subscriptions SET plan_id = (SELECT id FROM plans WHERE name = 'Business') WHERE tenant_id = $1`, [tenantId]);
const week = [1, 2, 3, 4, 5, 6, 7];
const branchId = await create('/branches', {
  name: 'Main',
  address: '1 Main Street',
  city: 'Colombo',
  openingHours: week.map((weekday) => ({ weekday, opens: '09:00', closes: '19:00' })),
});
const serviceId = await create('/services', { name: 'Haircut', durationMinutes: 30, price: '2500', branchIds: [branchId] });
const employees: string[] = [];
for (let i = 0; i < 8; i++) {
  const id = await create('/employees', { fullName: `Person ${i}`, branchIds: [branchId], serviceIds: [serviceId] });
  await must('PUT', `/employees/${id}/schedule`, { workingHours: week.map((weekday) => ({ branchId, weekday, starts: '09:00', ends: '19:00', breaks: [] })) });
  employees.push(id);
}
const { slug } = await must<{ slug: string }>('GET', '/salon/profile');
await must('PUT', '/salon/profile', { name: `Load ${slug}`, slug, description: 'Load test', phone: '0112345678', categories: ['hair-salon'] });
await must('POST', '/salon/publish');

// ---- Many other salons, and years of past appointments, written directly
await db.query(
  `WITH t AS (INSERT INTO tenants (name) SELECT 'Other salon ' || g FROM generate_series(1, $1::int) g RETURNING id, name),
     s AS (INSERT INTO salons (tenant_id, slug, published_at) SELECT id, 'load-' || id, now() FROM t),
     u AS (INSERT INTO subscriptions (tenant_id, plan_id) SELECT t.id, p.id FROM t CROSS JOIN plans p WHERE p.is_default),
     v AS (INSERT INTO services (tenant_id, name, duration_minutes, price) SELECT id, 'Haircut', 30, 2500 FROM t),
     e AS (INSERT INTO employees (tenant_id, full_name) SELECT id, 'Person' FROM t)
   INSERT INTO branches (tenant_id, name, address, city) SELECT id, 'Main', '1 Main Street', 'Kandy' FROM t`,
  [TENANTS],
);
/** In steps with their own statistics, because PostgreSQL plans one large statement badly. */
async function fill(tenantIds: string[], appointments: number): Promise<void> {
  const people = Math.max(1, Math.ceil(appointments / 10));
  await db.query('DROP TABLE IF EXISTS place, person, visit');
  await db.query(
    `CREATE TEMP TABLE place AS SELECT t.id AS tenant_id, (SELECT id FROM branches WHERE tenant_id = t.id LIMIT 1) AS branch_id,
       (SELECT id FROM services WHERE tenant_id = t.id LIMIT 1) AS service_id, (SELECT array_agg(id) FROM employees WHERE tenant_id = t.id) AS staff
     FROM tenants t WHERE t.id = ANY ($1::uuid[])`,
    [tenantIds],
  );
  await db.query('CREATE TEMP TABLE person AS SELECT gen_random_uuid() AS id, tenant_id, n FROM place, generate_series(1, $1::int) n', [people]);
  await db.query('ANALYZE place, person');
  await db.query(
    `INSERT INTO customers (id, tenant_id, full_name, phone, created_at)
     SELECT id, tenant_id, 'Customer ' || n, '+9477' || lpad(n::text, 7, '0'), now() - interval '2 years' FROM person`,
  );
  await db.query(
    `CREATE TEMP TABLE visit AS SELECT gen_random_uuid() AS id, p.*, c.id AS customer_id, g,
       date_trunc('hour', now()) - interval '1 day' - (g / cardinality(p.staff)) * interval '1 hour' AS starts_at
     FROM person c JOIN place p USING (tenant_id) JOIN generate_series(1, $1::int) g ON c.n = 1 + g % $2::int`,
    [appointments, people],
  );
  await db.query(
    `INSERT INTO appointments (id, tenant_id, branch_id, employee_id, customer_id, reference, status, source, starts_at, ends_at,
       blocked_from, blocked_until, contact_name, currency, total_price)
     SELECT id, tenant_id, branch_id, staff[1 + g % cardinality(staff)], customer_id, 'LOAD-' || id,
       (CASE WHEN g % 10 = 0 THEN 'CANCELLED' ELSE 'COMPLETED' END)::"AppointmentStatus", 'STAFF',
       starts_at, starts_at + interval '30 min', starts_at, starts_at + interval '30 min', 'Customer', 'LKR', 2500 FROM visit`,
  );
  await db.query(
    `INSERT INTO appointment_items (tenant_id, appointment_id, service_id, position, service_name, duration_minutes, price, currency)
     SELECT tenant_id, id, service_id, 0, 'Haircut', 30, 2500, 'LKR' FROM visit`,
  );
}
await fill([tenantId], APPOINTMENTS);
const others = await db.query<{ id: string }>("SELECT id FROM tenants WHERE name LIKE 'Other salon %'");
await fill(others.rows.map((row) => row.id), Math.ceil(APPOINTMENTS / 40));
await db.query('ANALYZE');
const { rows } = await db.query<{ count: string }>('SELECT count(*) FROM appointments');
console.log(`${rows[0]!.count} appointments, ${others.rows.length + 1} salons, ${USERS} simultaneous users`);

// ---- Speed
const availability = (offset: number) => `/public/salons/${slug}/availability?date=${localDate(offset)}&branchId=${branchId}&serviceIds=${serviceId}`;
const SCENARIOS: Record<string, { path: () => string; signedIn?: boolean }> = {
  'Search salons': { path: () => `/public/salons?q=salon%20${randomInt(TENANTS) + 1}` },
  'Salon page': { path: () => `/public/salons/${slug}` },
  'Free times': { path: () => availability(randomInt(1, 50)) },
  'Calendar week': { path: () => `/appointments?from=${localDate(-8)}&to=${localDate(-2)}&pageSize=100`, signedIn: true },
  Dashboard: { path: () => '/reports/summary', signedIn: true },
  'Find a customer': { path: () => `/customers?q=077${randomInt(1000, 2000)}`, signedIn: true },
  'Report, 90 days': { path: () => `/reports/revenue?from=${localDate(-90)}&to=${localDate(-1)}&groupBy=month`, signedIn: true },
};
let failed = false;
const table: Record<string, object> = {};
for (const [name, { path, signedIn = false }] of Object.entries(SCENARIOS)) {
  const times: number[] = [];
  const errors = new Set<number>();
  const until = Date.now() + SECONDS * 1000;
  await Promise.all(
    Array.from({ length: USERS }, async () => {
      while (Date.now() < until) {
        const start = performance.now();
        const { status } = await send('GET', path(), undefined, signedIn);
        times.push(performance.now() - start);
        if (status !== 200) errors.add(status);
      }
    }),
  );
  times.sort((x, y) => x - y);
  const at = (part: number) => Math.round(times[Math.floor((times.length - 1) * part)]!);
  const p95 = at(0.95);
  if (errors.size > 0 || p95 > LIMIT_MS) failed = true;
  table[name] = { 'per second': Math.round(times.length / SECONDS), 'median ms': at(0.5), 'p95 ms': p95, errors: [...errors].join() || 'none' };
}
console.table(table);

// ---- A rush for the same times: 100 guests, one person, five starting times
const date = localDate(7);
const rush = await Promise.all(
  Array.from({ length: 100 }, (_, i) =>
    send(
      'POST',
      '/public/appointments',
      {
        salonSlug: slug,
        branchId,
        serviceIds: [serviceId],
        employeeId: employees[0],
        startsAt: `${date}T${10 + (i % 5)}:00`,
        requestId: randomUUID(),
        fullName: `Guest ${i}`,
        phone: `077${String(5_000_000 + i)}`,
      },
      false,
    ),
  ),
);
const answers = rush.reduce<Record<number, number>>((all, { status }) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {});
const overlaps = await db.query(
  `SELECT 1 FROM appointments a JOIN appointments b ON a.employee_id = b.employee_id AND a.id < b.id
     AND a.blocked_from < b.blocked_until AND b.blocked_from < a.blocked_until
   WHERE a.tenant_id = $1 AND a.starts_at > now() AND a.status <> 'CANCELLED' AND b.status <> 'CANCELLED'`,
  [tenantId],
);
console.log('100 guests for 5 times:', answers, `double bookings: ${overlaps.rowCount}`);
if (answers[201] !== 5 || answers[409] !== 95 || overlaps.rowCount !== 0) failed = true;

await db.end();
if (failed) {
  console.error(`Failed: an error, a double booking, or a p95 above ${LIMIT_MS} ms.`);
  process.exitCode = 1;
}

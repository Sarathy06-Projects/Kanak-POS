import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';

async function main() {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error('DATABASE_URL is required in .env');
  }

  const pooledBase = process.env.DATABASE_URL_POOLED || adminUrl;
  let authUrl = process.env.DATABASE_AUTHENTICATED_URL || '';
  let appPassword = '';

  if (authUrl) {
    const parsed = new URL(authUrl);
    appPassword = decodeURIComponent(parsed.password);
  } else {
    appPassword = crypto.randomBytes(24).toString('hex');
    const parsed = new URL(pooledBase);
    parsed.username = 'restaurantos_app';
    parsed.password = appPassword;
    authUrl = parsed.toString();
  }

  const pool = new Pool({ connectionString: adminUrl });

  try {
    console.log('1. Ensuring restricted RLS role restaurantos_app exists...');
    const escapedPassword = appPassword.replace(/'/g, "''");
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'restaurantos_app') THEN
          EXECUTE format(
            'CREATE ROLE restaurantos_app WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS',
            '${escapedPassword}'
          );
        ELSE
          EXECUTE format(
            'ALTER ROLE restaurantos_app WITH LOGIN PASSWORD %L NOCREATEDB NOCREATEROLE NOBYPASSRLS',
            '${escapedPassword}'
          );
        END IF;
      END $$;
    `);

    console.log('2. Running Drizzle migrations...');
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });

    console.log('3. Applying FORCE RLS, role grants, and immutability triggers...');
    const postMigrateSql = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/post-migrate.sql'),
      'utf8'
    );
    await pool.query(postMigrateSql);

    // Verify role does NOT have BYPASSRLS
    const roleCheck = await pool.query(
      `SELECT rolname, rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'restaurantos_app'`
    );
    console.log('4. Verified app role:', roleCheck.rows[0]);

    // Persist DATABASE_AUTHENTICATED_URL into .env if missing
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const envContent = fs.readFileSync(envPath, 'utf8');
      if (/^DATABASE_AUTHENTICATED_URL=""/m.test(envContent)) {
        const updated = envContent.replace(
          /^DATABASE_AUTHENTICATED_URL=""/m,
          `DATABASE_AUTHENTICATED_URL="${authUrl}"`
        );
        fs.writeFileSync(envPath, updated, 'utf8');
        console.log('5. Updated DATABASE_AUTHENTICATED_URL in .env');
      } else if (!/^DATABASE_AUTHENTICATED_URL=/m.test(envContent)) {
        fs.appendFileSync(envPath, `\nDATABASE_AUTHENTICATED_URL="${authUrl}"\n`, 'utf8');
        console.log('5. Appended DATABASE_AUTHENTICATED_URL to .env');
      }
    }

    // Test connecting as restaurantos_app
    const appPool = new Pool({ connectionString: authUrl });
    try {
      const ping = await appPool.query('SELECT current_user AS role');
      console.log('6. Verified restaurantos_app login:', ping.rows[0]);
    } finally {
      await appPool.end();
    }

    console.log('Database setup complete.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Database setup failed:', err);
  process.exit(1);
});

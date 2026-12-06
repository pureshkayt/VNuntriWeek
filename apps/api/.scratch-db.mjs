import pg from 'pg';
const admin = new pg.Client({ connectionString: process.env.ADMIN_URL });
await admin.connect();
const exists = await admin.query('select 1 from pg_database where datname=$1', ['nutriweek_test']);
if (exists.rowCount === 0) { await admin.query('CREATE DATABASE nutriweek_test'); console.log('created nutriweek_test'); } else { console.log('nutriweek_test already exists'); }
const test = new pg.Client({ connectionString: process.env.TEST_URL });
await test.connect();
const t = await test.query("select table_name from information_schema.tables where table_schema='public' order by table_name");
console.log('tables in test db:', t.rowCount, t.rows.slice(0,5).map(r=>r.table_name).join(','));
const d = await admin.query("select datname from pg_database where datname like 'nutriweek%' order by datname");
console.log('dbs:', d.rows.map(r=>r.datname).join(', '));
await test.end(); await admin.end();

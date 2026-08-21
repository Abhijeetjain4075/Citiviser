import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL || "postgresql://citiviser_app:citi%40321@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres", {prepare: false, idle_timeout: 10});
const rows = await sql`SELECT id, title, LEFT(body, 600) AS body_preview, LENGTH(body) AS body_len, cover_image FROM blogs WHERE id = 'bhopal-conference-rooms-monsoon-guide-h4nf'`;
for (const r of rows) {
  console.log('ID:', r.id);
  console.log('Title:', r.title);
  console.log('Body length:', r.body_len);
  console.log('Cover:', r.cover_image);
  console.log('Body preview:');
  console.log(r.body_preview);
}
await sql.end();

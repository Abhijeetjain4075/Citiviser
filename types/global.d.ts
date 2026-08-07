// types/global.d.ts — Type declarations for non-TS imports
//
// Tells TypeScript about webpack `?raw` imports, which are used
// to bundle the Drizzle migration SQL files into the serverless
// run-migrations endpoint (Vercel doesn't ship the db/migrations/
// meta folder to functions, so we use ?raw to inline the SQL).

declare module "*?raw" {
  const content: string;
  export default content;
}

declare module "*.sql?raw" {
  const content: string;
  export default content;
}

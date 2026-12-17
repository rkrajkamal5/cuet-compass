import { env } from './src/config/env.js';
import { initializeDatabase } from './database/init.js';
import { createApp } from './src/app.js';

async function start() {
  await initializeDatabase();
  const app = createApp();

  app.listen(env.port, () => {
    console.log(`CUET Compass running at http://localhost:${env.port} (${env.dbClient})`);
  });
}

start().catch((err) => {
  console.error('Failed to start CUET Compass server:', err);
  process.exit(1);
});

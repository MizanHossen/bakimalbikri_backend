import dotenv from 'dotenv';
import app from './src/app.js';
import { testDbConnection } from './src/infrastructure/database/connection.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 5000;

async function bootstrap() {
  console.log('Bootstrapping BakiMalBikri Backend...');

  const dbConnected = await testDbConnection();
  if (dbConnected) {
    console.log('Connected to TiDB Cloud / MySQL database successfully.');
  } else {
    console.warn('Warning: Could not connect to MySQL database on startup.');
    console.warn('Check .env DB_* variables and run `npm run db:init` & `npm run db:seed`.');
  }

  app.listen(PORT, () => {
    console.log(`BakiMalBikri Server running on: http://localhost:${PORT}`);
    console.log(`API Base URL: http://localhost:${PORT}/api/v1`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal Server Startup Error:', err);
  process.exit(1);
});

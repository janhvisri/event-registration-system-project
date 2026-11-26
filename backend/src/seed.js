const { connectDB, disconnectDB } = require('./config/db');

async function seed() {
  await connectDB();
  // Add seed logic here once models are created.
  console.log('Seed script connected successfully (no seed data configured yet).');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });

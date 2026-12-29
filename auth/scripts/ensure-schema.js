'use strict';

// Creates the auth schema + tables, then exits. The game migrations in
// /migrations reference auth.* tables, so on an empty database this has to run
// before `npm run migrate`.
const { store } = require('@auth/shared');

(async () => {
  const handle = await store.connect();
  await store.ensureSchema(handle);
  await store.close();
  console.log('[ensure-schema] auth schema ready');
  process.exit(0);
})().catch((err) => {
  console.error(`[ensure-schema] ${err.message}`);
  process.exit(1);
});

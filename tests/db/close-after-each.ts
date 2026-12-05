import { afterEach } from 'vitest';
import { closeTestDbs } from './harness';

// Release each test's PGlite (WASM memory) once the test is done.
afterEach(async () => {
  await closeTestDbs();
});

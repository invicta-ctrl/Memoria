// The sample for the browser tests, built into one script by owner.setup.ts.
import { SCHEMA_VERSION } from '../../src/core/data-adapter';
import { createSeed } from './sample';

(window as unknown as { memoriaSample: () => string }).memoriaSample = () => JSON.stringify({ version: SCHEMA_VERSION, data: createSeed(new Date()) });

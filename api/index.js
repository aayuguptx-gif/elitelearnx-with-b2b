import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const mod = require('./_bundle.cjs');
const handler = mod.default || mod;

export default handler;

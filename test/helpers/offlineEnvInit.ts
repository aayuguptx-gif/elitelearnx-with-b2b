import dotenv from 'dotenv';

// Load AI keys & non-blocking config from .env without enabling Supabase or local disk writes.
dotenv.config();
process.env.USE_SUPABASE = 'false';
process.env.DISABLE_LOCAL_DISK_DB = 'true';

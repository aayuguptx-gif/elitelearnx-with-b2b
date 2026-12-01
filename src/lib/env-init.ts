import fs from "fs";
import path from "path";
import dotenv from "dotenv";

try {
  const envPath = path.join(process.cwd(), ".env");
  const envExamplePath = path.join(process.cwd(), ".env.example");

  if (fs.existsSync(envPath)) {
    dotenv.config({ override: process.env.SKIP_DOTENV_OVERRIDE !== "true" });
  } else if (fs.existsSync(envExamplePath)) {
    console.log("[ENV_INIT] .env file not found. Loading configuration directly from .env.example into memory to avoid file-watcher restart loops.");
    const envConfig = dotenv.parse(fs.readFileSync(envExamplePath, "utf-8"));
    for (const key in envConfig) {
      if (process.env[key] === undefined || process.env[key] === "") {
        process.env[key] = envConfig[key];
      }
    }
  }
} catch (e) {
  console.error("Failed to initialize environment", e);
}

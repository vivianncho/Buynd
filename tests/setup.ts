import "dotenv/config";

// Integration tests always run against TEST_DATABASE_URL, never DATABASE_URL.
const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl) process.env.DATABASE_URL = testUrl;
process.env.APP_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0000";
(process.env as Record<string, string>).NODE_ENV = "test";
process.env.DEMO_MODE = "true";

// Vercel serverless function entry point.
// The existing Express app (server/index.ts) is reused unchanged;
// vercel.json rewrites every /api/* request to this function.
import app from "../server/index.js";

export default app;

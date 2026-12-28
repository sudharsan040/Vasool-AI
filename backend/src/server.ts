import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { seedDemoData } from "./seedData.js";
import { businessRouter } from "./routes/business.js";
import { customersRouter } from "./routes/customers.js";
import { invoicesRouter } from "./routes/invoices.js";
import { callsRouter } from "./routes/calls.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { escalationsRouter } from "./routes/escalations.js";
import { paymentsRouter } from "./routes/payments.js";
import { checkoutRouter } from "./routes/checkout.js";
import { emailsRouter } from "./routes/emails.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// On a fresh deploy (e.g. a hosted demo with an ephemeral filesystem) there is
// no data yet; auto-seed the PRD's worked example so the app is immediately
// demoable without shell access to run `npm run seed`.
const existingBusiness = db.prepare("SELECT id FROM business LIMIT 1").get();
if (!existingBusiness && process.env.AUTO_SEED !== "false") {
  seedDemoData();
  console.log("No business found — auto-seeded the demo dataset.");
}

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api/business", businessRouter);
app.use("/api/customers", customersRouter);
app.use("/api/invoices", invoicesRouter);
app.use("/api/calls", callsRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/escalations", escalationsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/checkout", checkoutRouter);
app.use("/api/emails", emailsRouter);

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Serve the built frontend (if present) so this one service can host the
// whole app behind a single public URL — e.g. for a hosted demo deploy.
const frontendDist = path.join(__dirname, "..", "..", "frontend", "dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || "internal error" });
});

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`Vasool AI backend listening on :${PORT}`);
});

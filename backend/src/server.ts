import express from "express";
import cors from "cors";
import { businessRouter } from "./routes/business.js";
import { customersRouter } from "./routes/customers.js";
import { invoicesRouter } from "./routes/invoices.js";
import { callsRouter } from "./routes/calls.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { escalationsRouter } from "./routes/escalations.js";
import { paymentsRouter } from "./routes/payments.js";
import { checkoutRouter } from "./routes/checkout.js";
import { emailsRouter } from "./routes/emails.js";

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

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || "internal error" });
});

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`Vasool AI backend listening on :${PORT}`);
});

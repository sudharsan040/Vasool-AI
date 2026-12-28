import { Router } from "express";
import { db } from "../db.js";

export const emailsRouter = Router();

emailsRouter.get("/", (_req, res) => {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) return res.json([]);
  const rows = db
    .prepare("SELECT * FROM email_log WHERE business_id = ? ORDER BY created_at DESC")
    .all(business.id);
  res.json(rows);
});

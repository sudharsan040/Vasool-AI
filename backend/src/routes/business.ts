import { Router } from "express";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";

export const businessRouter = Router();

businessRouter.get("/", (_req, res) => {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get();
  res.json(business || null);
});

businessRouter.post("/", (req, res) => {
  const { name, collection_identity, test_contact_email } = req.body;
  if (!name || !collection_identity) {
    return res.status(400).json({ error: "name and collection_identity are required" });
  }
  const existing = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (existing) {
    db.prepare(
      "UPDATE business SET name = ?, collection_identity = ?, test_contact_email = ? WHERE id = ?"
    ).run(name, collection_identity, test_contact_email || null, existing.id);
    return res.json(db.prepare("SELECT * FROM business WHERE id = ?").get(existing.id));
  }
  const id = nanoid();
  db.prepare(
    `INSERT INTO business (id, name, collection_identity, test_contact_email, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, name, collection_identity, test_contact_email || null, nowIso());
  res.status(201).json(db.prepare("SELECT * FROM business WHERE id = ?").get(id));
});

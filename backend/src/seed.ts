import { seedDemoData } from "./seedData.js";

const { businessId, customerId, secondCustomerId } = seedDemoData();
console.log("Seeded business:", businessId);
console.log("Seeded customers:", customerId, secondCustomerId);
console.log("Demo matches PRD section 3 example: INV-001..003 eligible (₹30,000), INV-004 not yet eligible, INV-005 not due.");

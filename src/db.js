import pg from "pg";
const { Pool } = pg;

export const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "yourpassword",
  database: process.env.DB_NAME || "clienttrackingdb",
  ssl: false
});

pool.on("connect", () => {
  console.log("📌 Connected to PostgreSQL (middleware)");
});

pool.on("error", (err) => {
  console.error("❌ PostgreSQL error (middleware):", err);
});

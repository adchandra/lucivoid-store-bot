const Database = require("better-sqlite3");
const path = require("path");

const dbPath = path.join(__dirname, "../../database.sqlite");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");

function addColumnIfNotExists(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  const exists = columns.some((col) => col.name === column);

  if (!exists) {
    db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
  }
}

function initDatabase() {
    db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price INTEGER NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT,
      video_url TEXT,
      file_url TEXT,
      access_role_id TEXT,
      access_channel_id TEXT,
      status TEXT DEFAULT 'ready',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      product_id INTEGER,
      product_name TEXT,
      order_type TEXT NOT NULL,
      budget INTEGER,
      deadline TEXT,
      request_detail TEXT,
      status TEXT DEFAULT 'pending',
      ticket_channel_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_channel_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      item_type TEXT NOT NULL,
      product_id INTEGER,
      product_name TEXT,
      category TEXT,
      price INTEGER DEFAULT 0,
      roblox_username TEXT,
      roblox_community TEXT,
      note TEXT,
      request_name TEXT,
      request_description TEXT,
      offered_budget INTEGER DEFAULT 0,
      requested_deadline TEXT,
      status TEXT DEFAULT 'cart',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      invoice_code TEXT NOT NULL,
      product_name TEXT NOT NULL,
      total_amount INTEGER NOT NULL,
      dp_amount INTEGER DEFAULT 0,
      remaining_amount INTEGER DEFAULT 0,
      payment_method TEXT,
      status TEXT DEFAULT 'unpaid',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      order_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      proof_url TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS testimonials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      rating INTEGER NOT NULL,
      review TEXT NOT NULL,
      product_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      order_id INTEGER,
      status TEXT DEFAULT 'open',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT,
      created_by TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

    addColumnIfNotExists("products", "access_role_id", "TEXT");
    addColumnIfNotExists("products", "access_channel_id", "TEXT");

    addColumnIfNotExists("orders", "order_mode", "TEXT DEFAULT 'ready_product'");
    addColumnIfNotExists("orders", "payment_due_at", "DATETIME");
    addColumnIfNotExists("orders", "payment_status", "TEXT DEFAULT 'unpaid'");

    console.log("✅ Database siap digunakan.");
}

module.exports = {
    db,
    initDatabase,
};
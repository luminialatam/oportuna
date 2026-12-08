USE oportuna;

CREATE TABLE IF NOT EXISTS mercado_publico_daily_quota (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  chile_date DATE NULL,
  total_requests INT UNSIGNED NOT NULL DEFAULT 0,
  enrichment_requests INT UNSIGNED NOT NULL DEFAULT 0,
  sync_requests INT UNSIGNED NOT NULL DEFAULT 0,
  user_requests INT UNSIGNED NOT NULL DEFAULT 0,
  bootstrap_guard TINYINT(1) NOT NULL DEFAULT 1,
  api_blocked_date DATE NULL,
  api_block_reason VARCHAR(32) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO mercado_publico_daily_quota (id,created_at) VALUES (1,UTC_TIMESTAMP());

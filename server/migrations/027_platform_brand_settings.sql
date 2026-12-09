-- Stores the public brand mark and its display bounds. One row is used by the application.
CREATE TABLE IF NOT EXISTS platform_brand_settings (
  singleton_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  logo_data MEDIUMBLOB NOT NULL,
  logo_mime VARCHAR(32) NOT NULL,
  max_width_px SMALLINT UNSIGNED NOT NULL,
  max_height_px SMALLINT UNSIGNED NOT NULL,
  logo_version CHAR(36) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

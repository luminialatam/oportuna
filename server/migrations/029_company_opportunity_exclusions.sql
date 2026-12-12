USE oportuna;

CREATE TABLE IF NOT EXISTS company_opportunity_exclusions (
  company_id BIGINT UNSIGNED NOT NULL,
  listing_code VARCHAR(100) NOT NULL,
  reason VARCHAR(500) NULL,
  created_by_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (company_id,listing_code),
  KEY idx_company_opportunity_exclusions_listing (listing_code),
  CONSTRAINT fk_company_opportunity_exclusions_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_company_opportunity_exclusions_user FOREIGN KEY (created_by_user_id) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

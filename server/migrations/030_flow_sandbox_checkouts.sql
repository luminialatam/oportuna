-- Apply manually to an isolated QA schema. Never run automatically at startup.
-- Sandbox payments do not modify company_subscriptions or grant paid entitlements.
CREATE TABLE flow_sandbox_checkouts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  company_id BIGINT UNSIGNED NOT NULL,
  requested_by BIGINT UNSIGNED NOT NULL,
  plan ENUM('escala','pro') NOT NULL,
  uf_date DATE NOT NULL,
  uf_value DECIMAL(12,2) NOT NULL,
  price_uf DECIMAL(6,2) NOT NULL,
  net_clp BIGINT UNSIGNED NOT NULL,
  vat_clp BIGINT UNSIGNED NOT NULL,
  total_clp BIGINT UNSIGNED NOT NULL,
  status ENUM('quoted','creating','payment_pending','paid','rejected','failed','expired') NOT NULL DEFAULT 'quoted',
  checkout_token VARCHAR(255) NULL,
  flow_order BIGINT UNSIGNED NULL,
  expires_at DATETIME NOT NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_flow_sandbox_token (checkout_token),
  UNIQUE KEY uq_flow_sandbox_order (flow_order),
  KEY idx_flow_sandbox_company (company_id,created_at),
  CONSTRAINT fk_flow_sandbox_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_flow_sandbox_user FOREIGN KEY (requested_by) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

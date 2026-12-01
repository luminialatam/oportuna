-- Apply once to the already selected Oportuna schema after verifying 026/027 and 018/019 prerequisites.
-- Compatible expansion: existing Vuela/Brilla subscription rows and terms are retained.
ALTER TABLE company_subscriptions
  MODIFY COLUMN plan ENUM('crece','vuela','brilla','escala','pro') NOT NULL DEFAULT 'crece',
  ADD COLUMN status ENUM('active','trialing','free') NOT NULL DEFAULT 'active' AFTER billing_period,
  ADD COLUMN trial_started_at DATETIME NULL AFTER status,
  ADD COLUMN trial_ends_at DATETIME NULL AFTER trial_started_at,
  ADD COLUMN paid_until DATETIME NULL AFTER trial_ends_at;

ALTER TABLE company_plan_change_requests
  MODIFY COLUMN requested_plan ENUM('crece','vuela','brilla','escala','pro') NOT NULL;

CREATE TABLE company_checkout_quotes (
  id CHAR(36) NOT NULL PRIMARY KEY,
  company_id BIGINT UNSIGNED NOT NULL,
  requested_by BIGINT UNSIGNED NOT NULL,
  plan ENUM('escala','pro') NOT NULL,
  purchase_type ENUM('initial','renewal') NOT NULL DEFAULT 'initial',
  uf_date DATE NOT NULL,
  uf_value DECIMAL(12,2) NOT NULL,
  price_uf DECIMAL(6,2) NOT NULL,
  net_clp BIGINT UNSIGNED NOT NULL,
  vat_clp BIGINT UNSIGNED NOT NULL,
  total_clp BIGINT UNSIGNED NOT NULL,
  status ENUM('quoted','payment_pending','paid','rejected','expired') NOT NULL DEFAULT 'quoted',
  checkout_token VARCHAR(100) NULL,
  flow_order BIGINT UNSIGNED NULL,
  expires_at DATETIME NOT NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_checkout_flow_order (flow_order),
  UNIQUE KEY uq_checkout_token (checkout_token),
  KEY idx_checkout_company_status (company_id,status,created_at),
  CONSTRAINT fk_checkout_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_checkout_user FOREIGN KEY (requested_by) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE company_flow_customers (
  company_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  flow_customer_id VARCHAR(80) NOT NULL,
  status ENUM('created','registration_pending','card_active','registration_failed') NOT NULL DEFAULT 'created',
  card_type VARCHAR(40) NULL,
  last4 CHAR(4) NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_flow_customer_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_flow_customer_user FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

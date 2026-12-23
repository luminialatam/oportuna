CREATE TABLE IF NOT EXISTS transactional_mail_tracking (
  correlation_id CHAR(36) NOT NULL PRIMARY KEY,
  purpose VARCHAR(24) NOT NULL,
  submission_state VARCHAR(16) NOT NULL,
  provider_message_id CHAR(36) NULL,
  created_at DATETIME NOT NULL,
  submitted_at DATETIME NULL,
  delivered_at DATETIME NULL,
  bounced_at DATETIME NULL,
  bounce_code INT UNSIGNED NULL,
  UNIQUE KEY uq_transactional_mail_provider_id (provider_message_id),
  KEY idx_transactional_mail_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

USE oportuna;

ALTER TABLE commercial_profiles
  ADD COLUMN contact_role VARCHAR(120) NULL AFTER email_contact,
  ADD COLUMN target_organisms JSON NULL AFTER terminos_excluidos;

ALTER TABLE company_search_preferences
  ADD COLUMN modalidades JSON NULL AFTER regiones;

ALTER TABLE appointments ADD COLUMN note VARCHAR(300) NULL, ADD INDEX idx_prov_time (provider_id, scheduled_at);

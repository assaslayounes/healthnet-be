ALTER TABLE requests
  ADD COLUMN accepted_provider_id INT NULL, ADD COLUMN note VARCHAR(300) NULL,
  ADD CONSTRAINT fk_req_accepted FOREIGN KEY (accepted_provider_id) REFERENCES providers(id);
ALTER TABLE request_targets
  ADD COLUMN note VARCHAR(300) NULL, ADD COLUMN distance_km DECIMAL(6,2) NULL,
  ADD UNIQUE KEY uq_target (request_id, provider_id);

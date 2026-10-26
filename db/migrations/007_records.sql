ALTER TABLE documents
  ADD COLUMN source ENUM('patient','lab','doctor') NOT NULL DEFAULT 'patient',
  ADD COLUMN uploaded_by INT NULL;
CREATE TABLE access_grants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL, provider_id INT NOT NULL,
  scope ENUM('all','selected') NOT NULL,
  expires_at DATETIME NOT NULL, revoked_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_prov_patient (provider_id, patient_id),
  FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
CREATE TABLE access_grant_documents (
  grant_id INT NOT NULL, document_id INT NOT NULL,
  PRIMARY KEY (grant_id, document_id),
  FOREIGN KEY (grant_id) REFERENCES access_grants(id) ON DELETE CASCADE,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

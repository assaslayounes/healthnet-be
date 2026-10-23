SET NAMES utf8mb4;
ALTER TABLE providers
  ADD COLUMN bio TEXT NULL, ADD COLUMN photo_key VARCHAR(500) NULL,
  ADD COLUMN consultation_price INT NULL,
  ADD COLUMN rating_avg DECIMAL(3,2) NOT NULL DEFAULT 0, ADD COLUMN rating_count INT NOT NULL DEFAULT 0;
ALTER TABLE documents
  CHANGE file_url file_key VARCHAR(500) NOT NULL,
  ADD COLUMN mime VARCHAR(100) NULL, ADD COLUMN size_bytes INT NULL;
CREATE TABLE reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  provider_id INT NOT NULL, patient_id INT NOT NULL,
  rating TINYINT NOT NULL, comment VARCHAR(500) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_review (provider_id, patient_id),
  FOREIGN KEY (provider_id) REFERENCES providers(id), FOREIGN KEY (patient_id) REFERENCES users(id)
) CHARACTER SET utf8mb4;
CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL, type VARCHAR(40) NOT NULL, title VARCHAR(160) NOT NULL, body VARCHAR(500) NULL,
  ref_id INT NULL, is_read TINYINT(1) DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, is_read), FOREIGN KEY (user_id) REFERENCES users(id)
) CHARACTER SET utf8mb4;

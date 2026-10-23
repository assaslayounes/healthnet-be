ALTER TABLE users MODIFY role ENUM('patient','doctor','dentist','pharmacy','lab','admin') NOT NULL DEFAULT 'patient';
CREATE TABLE patient_conditions (
  patient_id INT NOT NULL, code VARCHAR(40) NOT NULL,
  PRIMARY KEY (patient_id, code),
  FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
CREATE TABLE medications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL, name VARCHAR(120) NOT NULL, dose VARCHAR(60) NULL,
  times JSON NOT NULL, start_date DATE NOT NULL, end_date DATE NULL, note VARCHAR(300) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
CREATE TABLE medication_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  medication_id INT NOT NULL, log_date DATE NOT NULL, dose_time CHAR(5) NOT NULL,
  taken_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_log (medication_id, log_date, dose_time),
  FOREIGN KEY (medication_id) REFERENCES medications(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

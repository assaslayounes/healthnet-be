SET NAMES utf8mb4;
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role ENUM('patient','doctor','dentist','pharmacy','lab') NOT NULL DEFAULT 'patient',
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(30),
  password_hash VARCHAR(255) NOT NULL,
  lang ENUM('ar','en') DEFAULT 'ar',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4;
CREATE TABLE specialties (
  id INT AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(60) NOT NULL UNIQUE,
  name_ar VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL
) CHARACTER SET utf8mb4;
CREATE TABLE providers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type ENUM('doctor','dentist','pharmacy','lab') NOT NULL,
  specialty_id INT NULL,
  name VARCHAR(140) NOT NULL,
  wilaya VARCHAR(60), city VARCHAR(80), address VARCHAR(255),
  lat DECIMAL(9,6), lng DECIMAL(9,6), phone VARCHAR(30),
  is_available_today TINYINT(1) DEFAULT 1,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (specialty_id) REFERENCES specialties(id),
  INDEX (type, wilaya)
) CHARACTER SET utf8mb4;
CREATE TABLE documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  title VARCHAR(140) NOT NULL,
  kind ENUM('prescription','lab_result','radiology','report','other') DEFAULT 'other',
  file_url VARCHAR(500) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES users(id)
) CHARACTER SET utf8mb4;
CREATE TABLE shares (
  id INT AUTO_INCREMENT PRIMARY KEY,
  document_id INT NOT NULL,
  token CHAR(32) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
CREATE TABLE appointments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL, provider_id INT NOT NULL,
  scheduled_at DATETIME NOT NULL,
  priority ENUM('normal','urgent','critical') DEFAULT 'normal',
  status ENUM('pending','confirmed','done','cancelled') DEFAULT 'pending',
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (provider_id) REFERENCES providers(id)
) CHARACTER SET utf8mb4;
CREATE TABLE requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  kind ENUM('prescription','lab') NOT NULL,
  document_id INT NOT NULL,
  priority ENUM('normal','urgent','critical') DEFAULT 'normal',
  status ENUM('open','accepted','closed') DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (document_id) REFERENCES documents(id)
) CHARACTER SET utf8mb4;
CREATE TABLE request_targets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL, provider_id INT NOT NULL,
  response ENUM('pending','available','partial','unavailable') DEFAULT 'pending',
  responded_at DATETIME NULL,
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES providers(id)
) CHARACTER SET utf8mb4;
INSERT INTO specialties (slug,name_ar,name_en) VALUES
('general','طب عام','General Medicine'),('cardiology','أمراض القلب','Cardiology'),
('orthopedics','جراحة العظام','Orthopedics'),('gastro','الجهاز الهضمي','Gastroenterology'),
('pulmonology','الصدر والجهاز التنفسي','Pulmonology'),('pediatrics','طب الأطفال','Pediatrics'),
('ophthalmology','طب العيون','Ophthalmology'),('dermatology','الأمراض الجلدية','Dermatology'),
('gynecology','النساء والتوليد','Gynecology'),('psychiatry','الطب النفسي','Psychiatry'),
('ent','الأنف والأذن والحنجرة','ENT'),('neurology','الأعصاب','Neurology'),
('urology','المسالك البولية','Urology'),('nephrology','أمراض الكلى','Nephrology'),
('endocrinology','الغدد والسكري','Endocrinology'),('rheumatology','أمراض الروماتيزم','Rheumatology'),
('oncology','الأورام','Oncology'),('general_surgery','الجراحة العامة','General Surgery'),
('vascular','جراحة الأوعية','Vascular Surgery'),('infectious','الأمراض المعدية','Infectious Diseases'),
('physio','العلاج الطبيعي','Physiotherapy'),('nutrition','التغذية','Nutrition'),
('anesthesia','التخدير والإنعاش','Anesthesiology'),('radiology','الأشعة','Radiology');

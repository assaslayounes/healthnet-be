-- الوصفة الإلكترونية: وثيقة بلا ملف، محتواها JSON
ALTER TABLE documents
  MODIFY file_key VARCHAR(500) NULL,
  ADD COLUMN content JSON NULL,
  MODIFY kind ENUM('prescription','lab_result','radiology','report','other','lab_order') DEFAULT 'other';
-- رمز الحضور (QR) وإشعارات اقتراب الدور
ALTER TABLE appointments
  ADD COLUMN checkin_code CHAR(12) NULL, ADD COLUMN arrived_at DATETIME NULL,
  ADD COLUMN notified_near TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN notified_turn TINYINT(1) NOT NULL DEFAULT 0,
  ADD UNIQUE KEY uq_checkin (checkin_code);
UPDATE appointments SET checkin_code = SUBSTRING(MD5(CONCAT(id, RAND())), 1, 12) WHERE checkin_code IS NULL;

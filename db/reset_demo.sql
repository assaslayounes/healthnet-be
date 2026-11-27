-- إعادة تهيئة قاعدة البيانات بالبيانات التجريبية فقط (DZ HealthNet)
-- تحذير: يمسح كل المستخدمين (عدا حسابات الإدارة) وكل ما يرتبط بهم. نفّذه على القاعدة التجريبية فقط.
-- كلمة مرور كل الحسابات التجريبية: Demo@1234
-- ملاحظة: الملفات المرفوعة على القرص (مجلد uploads) لا يمسحها SQL، احذفها يدوياً إن أردت.
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS=0;
TRUNCATE TABLE access_grant_documents; TRUNCATE TABLE access_grants;
TRUNCATE TABLE medication_logs; TRUNCATE TABLE medications; TRUNCATE TABLE patient_conditions;
TRUNCATE TABLE reviews; TRUNCATE TABLE request_targets; TRUNCATE TABLE requests;
TRUNCATE TABLE notifications; TRUNCATE TABLE appointments;
TRUNCATE TABLE shares; TRUNCATE TABLE documents;
TRUNCATE TABLE providers; TRUNCATE TABLE specialties;
DELETE FROM users WHERE role <> 'admin';
SET FOREIGN_KEY_CHECKS=1;

INSERT INTO specialties (slug,name_ar,name_en) VALUES
('general','طب عام','General Medicine'),
('cardiology','أمراض القلب','Cardiology'),
('orthopedics','جراحة العظام','Orthopedics'),
('gastro','الجهاز الهضمي','Gastroenterology'),
('pulmonology','الصدر والجهاز التنفسي','Pulmonology'),
('pediatrics','طب الأطفال','Pediatrics'),
('ophthalmology','طب العيون','Ophthalmology'),
('dermatology','الأمراض الجلدية','Dermatology'),
('gynecology','النساء والتوليد','Gynecology'),
('psychiatry','الطب النفسي','Psychiatry'),
('ent','الأنف والأذن والحنجرة','ENT'),
('neurology','الأعصاب','Neurology'),
('urology','المسالك البولية','Urology'),
('nephrology','أمراض الكلى','Nephrology'),
('endocrinology','الغدد والسكري','Endocrinology'),
('rheumatology','أمراض الروماتيزم','Rheumatology'),
('oncology','الأورام','Oncology'),
('general_surgery','الجراحة العامة','General Surgery'),
('vascular','جراحة الأوعية','Vascular Surgery'),
('infectious','الأمراض المعدية','Infectious Diseases'),
('physio','العلاج الطبيعي','Physiotherapy'),
('nutrition','التغذية','Nutrition'),
('anesthesia','التخدير والإنعاش','Anesthesiology'),
('radiology','الأشعة','Radiology');

-- المستخدمون
INSERT INTO users (role,full_name,email,phone,password_hash) VALUES
('patient','مريض تجريبي','patient@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. سارة بوزيد','general1@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. أحمد حمدي','cardiology2@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. لمياء بن علي','dermatology3@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. كريم مرابط','pediatrics4@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. نادية شريف','gynecology5@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. يوسف عمراني','orthopedics6@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. ياسمين قريد','general7@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. محمد الأمين بلعيد','ent8@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. هدى سعيدي','ophthalmology9@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. رضا بوعلام','gastro10@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. سمير لعمامرة','neurology11@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('doctor','د. إلهام طالب','psychiatry12@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('dentist','د. عماد زروقي','dentist13@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('dentist','د. ريما بن صالح','dentist14@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('dentist','د. توفيق ساحلي','dentist15@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('pharmacy','صيدلية الأمل','pharmacy16@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('pharmacy','صيدلية النور','pharmacy17@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('pharmacy','صيدلية الشفاء','pharmacy18@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('pharmacy','صيدلية الحياة','pharmacy19@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('pharmacy','صيدلية المدينة','pharmacy20@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('pharmacy','صيدلية الوئام','pharmacy21@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('lab','مخبر الشفاء للتحاليل','lab22@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('lab','مخبر الأمل','lab23@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW'),
('lab','مخبر الفجر','lab24@demo.healthnet.dz','0555000000','$2b$10$4nD7GTOQTOFDESVmd7pHXO/nl6/xdQ.AZg4uIcvFa6ZD2BYVASeSW');

-- مقدمو الخدمة (قالمة)
INSERT INTO providers (user_id,type,specialty_id,name,wilaya,city,address,lat,lng,phone,consultation_price,rating_avg,rating_count,bio) VALUES
((SELECT id FROM users WHERE email='general1@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='general'),'د. سارة بوزيد','قالمة','قالمة','حي 1، قالمة',36.4555,7.4275,'0555000000',2000,4.7,31,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='cardiology2@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='cardiology'),'د. أحمد حمدي','قالمة','قالمة','حي 2، قالمة',36.474,7.404,'0555000000',2500,4.4,42,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='dermatology3@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='dermatology'),'د. لمياء بن علي','قالمة','قالمة','حي 3، قالمة',36.4425,7.4305,'0555000000',3000,4.1,53,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pediatrics4@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='pediatrics'),'د. كريم مرابط','قالمة','قالمة','حي 4، قالمة',36.461,7.407,'0555000000',1500,4.8,64,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='gynecology5@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='gynecology'),'د. نادية شريف','قالمة','قالمة','حي 5، قالمة',36.4795,7.4335,'0555000000',2000,4.5,75,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='orthopedics6@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='orthopedics'),'د. يوسف عمراني','قالمة','قالمة','حي 6، قالمة',36.448,7.41,'0555000000',2500,4.2,86,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='general7@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='general'),'د. ياسمين قريد','قالمة','قالمة','حي 7، قالمة',36.4665,7.4365,'0555000000',3000,4.9,97,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='ent8@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='ent'),'د. محمد الأمين بلعيد','قالمة','قالمة','حي 8، قالمة',36.485,7.413,'0555000000',1500,4.6,108,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='ophthalmology9@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='ophthalmology'),'د. هدى سعيدي','قالمة','قالمة','حي 9، قالمة',36.4535,7.4395,'0555000000',2000,4.3,119,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='gastro10@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='gastro'),'د. رضا بوعلام','قالمة','قالمة','حي 10، قالمة',36.472,7.416,'0555000000',2500,4.0,130,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='neurology11@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='neurology'),'د. سمير لعمامرة','قالمة','قالمة','حي 11، قالمة',36.4405,7.4425,'0555000000',3000,4.7,141,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='psychiatry12@demo.healthnet.dz'),'doctor',(SELECT id FROM specialties WHERE slug='psychiatry'),'د. إلهام طالب','قالمة','قالمة','حي 12، قالمة',36.459,7.419,'0555000000',1500,4.4,152,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='dentist13@demo.healthnet.dz'),'dentist',NULL,'د. عماد زروقي','قالمة','قالمة','حي 13، قالمة',36.4775,7.4455,'0555000000',2000,4.1,163,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='dentist14@demo.healthnet.dz'),'dentist',NULL,'د. ريما بن صالح','قالمة','قالمة','حي 14، قالمة',36.446,7.422,'0555000000',2000,4.8,174,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='dentist15@demo.healthnet.dz'),'dentist',NULL,'د. توفيق ساحلي','قالمة','قالمة','حي 15، قالمة',36.4645,7.4485,'0555000000',2000,4.5,185,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pharmacy16@demo.healthnet.dz'),'pharmacy',NULL,'صيدلية الأمل','قالمة','قالمة','حي 16، قالمة',36.483,7.425,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pharmacy17@demo.healthnet.dz'),'pharmacy',NULL,'صيدلية النور','قالمة','قالمة','حي 17، قالمة',36.4515,7.4015,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pharmacy18@demo.healthnet.dz'),'pharmacy',NULL,'صيدلية الشفاء','قالمة','قالمة','حي 18، قالمة',36.47,7.428,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pharmacy19@demo.healthnet.dz'),'pharmacy',NULL,'صيدلية الحياة','قالمة','قالمة','حي 19، قالمة',36.4385,7.4045,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pharmacy20@demo.healthnet.dz'),'pharmacy',NULL,'صيدلية المدينة','قالمة','قالمة','حي 20، قالمة',36.457,7.431,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='pharmacy21@demo.healthnet.dz'),'pharmacy',NULL,'صيدلية الوئام','قالمة','قالمة','حي 21، قالمة',36.4755,7.4075,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='lab22@demo.healthnet.dz'),'lab',NULL,'مخبر الشفاء للتحاليل','قالمة','قالمة','حي 22، قالمة',36.444,7.434,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='lab23@demo.healthnet.dz'),'lab',NULL,'مخبر الأمل','قالمة','قالمة','حي 23، قالمة',36.4625,7.4105,'0555000000',NULL,0,0,'بيانات تجريبية'),
((SELECT id FROM users WHERE email='lab24@demo.healthnet.dz'),'lab',NULL,'مخبر الفجر','قالمة','قالمة','حي 24، قالمة',36.481,7.437,'0555000000',NULL,0,0,'بيانات تجريبية');

-- تحقق سريع
SELECT type, COUNT(*) AS n FROM providers GROUP BY type;

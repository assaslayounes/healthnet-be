# healthnet-be
1. أنشئ MySQL Add-on على Clever Cloud، ثم نفّذ بالترتيب: `db/schema.sql` ثم `db/migrations/002_extend.sql`.
2. `cp .env.example .env` وعبّئ المتغيرات (STORAGE_DRIVER=local للتطوير).
3. `npm i && npm run dev` (المنفذ 4000).
4. `npm test` يشغّل الاختبارات على قاعدة `.env` (تحذف بياناتها الخاصة بها `t+*@test.dz` بعد الانتهاء، فاستعمل قاعدة تجريبية).

## الدفعة الثانية
نفّذ `db/migrations/003_batch2.sql` ثم `npm test`. تضيف: المواعيد، الوثائق والمشاركة بالرمز المؤقت (QR)، والإشعارات.

## الدفعة الثالثة
نفّذ `db/migrations/004_requests.sql` ثم `npm test`. تضيف: طلبات الوصفة والتحاليل (أقرب 3، أول رد "متوفر" يحجز، قبول المريض، توسيع البحث، صندوق وارد).

## الدفعة الرابعة
نفّذ `db/migrations/005_batch4.sql` ثم `npm test` (4 ملفات).
بيانات تجريبية للواجهة: `npm run seed` (يضيف أطباء وصيدليات ومخابر في قالمة، والدخول `patient@demo.healthnet.dz` / `Demo@1234`)، و`npm run seed:reset` لحذفها. مرجع الواجهات في `docs/API.md`.

## الدفعة الخامسة (الإدارة والأمراض المزمنة)
1. نفّذ `db/migrations/006_admin_health.sql`.
2. أنشئ حساب الإدارة: `npm run admin:create -- admin@healthnet.dz 'Admin@12345'`.
3. لإعادة التهيئة من لوحة الإدارة ضع `ALLOW_ADMIN_RESET=true` في `.env` (للتجربة فقط).
4. `npm test` (6 ملفات).

## الدفعة السادسة (الملف الطبي المشترك)
نفّذ `db/migrations/007_records.sql` على قاعدتك (Clever Cloud الآن، وعلى قاعدة الخادم المحلي لاحقاً)، ثم `npm test` (7 ملفات).

## الدفعة السابعة
نفّذ `db/migrations/008_queue_eprescription.sql` ثم `npm test` (8 ملفات).
لإعادة قاعدة التجربة إلى حالتها الأصلية: نفّذ `db/reset_demo.sql` (يمسح كل شيء عدا حسابات الإدارة ويعيد بيانات `seed` بكلمة المرور `Demo@1234`).

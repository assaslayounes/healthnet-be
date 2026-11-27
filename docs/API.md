# مرجع واجهات healthnet-be (للواجهة الأمامية)
القاعدة: `/api`. الرمز في الترويسة: `Authorization: Bearer <token>`. الأخطاء: `{ error: "code", details? }`. الترقيم: `?page=1&limit=20` ← `{ items, page, limit }`.
الأدوار: patient، doctor، dentist، pharmacy، lab. «مقدم خدمة» = الأربعة غير المريض.

## الحساب
| الطريقة والمسار | الدور | ملاحظات |
|---|---|---|
| POST /auth/register | عام | `{fullName,email,password,phone?,role,provider?}`؛ مقدم الخدمة يحتاج `provider:{name,wilaya,specialtySlug*,city?,address?,lat?,lng?}` (*للطبيب). يعيد `{token,user}` |
| POST /auth/login | عام | `{email,password}` ← `{token,user}` |
| GET /me | أي | بيانات الحساب مع `provider` إن وُجد |
| PATCH /me | أي | `{fullName?,phone?,lang?}` |
| POST /me/password | أي | `{current,next}` |

## مقدمو الخدمة
| GET /specialties | عام | 24 تخصصاً |
|---|---|---|
| GET /providers | عام | `type,specialty,wilaya,q,lat,lng,availableToday,page,limit`؛ مع lat/lng يُرتَّب بالأقرب ويضيف `distance_km` |
| GET /providers/featured | عام | `limit` ← `{items}` أعلى الأطباء تقييماً |
| GET /providers/:id | عام | تفاصيل |
| PATCH /providers/me | مقدم خدمة | `name,address,city,phone,bio,consultationPrice,lat,lng,isAvailableToday` |
| GET /providers/:id/reviews | عام | التقييمات (الاسم الأول فقط) |
| POST /providers/:id/reviews | patient | `{rating 1-5,comment?}`؛ يشترط موعداً منتهياً أو طلباً قُبل لديه، وإلا 403 `not_eligible` |
| DELETE /providers/:id/reviews/mine | patient | |

## المواعيد (doctor, dentist, lab)
| POST /appointments | patient | `{providerId,scheduledAt (ISO),note?}`؛ 409 `slot_taken` |
|---|---|---|
| GET /appointments/mine | patient | `status?` |
| POST /appointments/:id/cancel | patient | |
| GET /appointments/incoming | مقدم خدمة | `status,from,to`، مرتبة بالأولوية ثم الوقت |
| PATCH /appointments/:id | مقدم خدمة | `{status?: confirmed|done|cancelled, priority?: normal|urgent|critical}` |

## الوثائق والمشاركة
| POST /documents | patient | multipart: `file` (pdf/jpg/png ≤10MB)، `title`، `kind` |
|---|---|---|
| GET /documents | patient | `kind?` |
| GET /documents/:id/url | patient | رابط مؤقت 5 دقائق |
| DELETE /documents/:id | patient | 409 `document_in_use` إن استُعملت في طلب |
| POST /documents/:id/shares | patient | `{ttlMinutes 5-1440}` ← `{token,expiresAt,path}`؛ يُعرض كـ QR |
| DELETE /shares/:token | patient | إبطال |
| GET /shares/:token | مقدم خدمة | الوثيقة ورابطها المؤقت |

## طلبات الوصفة والتحاليل
| POST /requests | patient | `{kind: prescription|lab, documentId, lat, lng, radiusKm?, maxTargets?, priority?: normal|urgent, note?}` ← `{id,targets}` |
|---|---|---|
| GET /requests/mine | patient | |
| GET /requests/:id | patient | التفاصيل وردود كل مقدم خدمة |
| POST /requests/:id/accept | patient | `{providerId}` (رده متوفر أو جزئي) |
| POST /requests/:id/expand | patient | `{lat,lng,radiusKm?,extra?}` |
| POST /requests/:id/close | patient | |
| GET /requests/inbox | pharmacy, lab | `response?`؛ يتضمن `closed_for_me` |
| GET /requests/inbox/:id | pharmacy, lab | التفاصيل مع رابط الوثيقة |
| POST /requests/:id/respond | pharmacy, lab | `{response: available|partial|unavailable, note?}`؛ أول `available` يحجز الطلب |

## الإشعارات
| GET /notifications | أي | `{items,unread}` |
|---|---|---|
| POST /notifications/read | أي | `{ids?}` (بلا ids يحدد الكل) |

## الملفات المحلية
`GET /files/*?exp&sig` تقدّمها الخلفية عند `STORAGE_DRIVER=local` فقط، وفي S3 تأتي الروابط مباشرة.

## الإدارة (admin فقط)
| GET /admin/stats | admin | أعداد المرضى ومقدمي الخدمة والمواعيد والطلبات والوثائق |
|---|---|---|
| GET /admin/users | admin | `role,q,page,limit` |
| DELETE /admin/users/:id | admin | يحذف الحساب وكل ما يرتبط به (لا يحذف الإدارة ولا نفسه) |
| POST /admin/reset | admin | `{confirm:"RESET"}`؛ معطل ما لم يكن `ALLOW_ADMIN_RESET=true` |
إنشاء حساب إدارة: `npm run admin:create -- email password`.

## الأمراض المزمنة والتذكير بالدواء (patient)
| GET/PUT /health/conditions | patient | `{conditions:[diabetes,hypertension,asthma,heart_disease,kidney_disease,thyroid,epilepsy,arthritis,other]}` |
|---|---|---|
| POST /medications | patient | `{name,dose?,times:["08:00","20:00"],startDate?,endDate?,note?}` |
| GET /medications | patient | الأدوية الفعالة |
| PATCH/DELETE /medications/:id | patient | |
| GET /medications/schedule?date=YYYY-MM-DD | patient | جرعات اليوم مرتبة بالوقت مع `taken` |
| POST/DELETE /medications/:id/taken | patient | `{date,time}` تسجيل جرعة أو التراجع عنها |

## الملف الطبي المشترك (الدفعة السادسة)
| POST /requests/:id/result | lab | multipart: `file`، `title?`؛ فقط المخبر الذي حُجز لديه الطلب (403 `not_accepted_provider`). تُضاف الوثيقة إلى المريض بمصدر `lab` ويصله إشعار |
|---|---|---|
| POST /appointments/:id/report | doctor, dentist | multipart: `file`، `title`، `kind: report|prescription`؛ بعد موعد منتهٍ فقط (409 `not_done`)، مصدرها `doctor` |
| POST /access-grants | patient | `{providerId, documentIds?: number[] (بلا قيمة = كل الوثائق الحالية والمستقبلية), days: 1-30}` |
| GET /access-grants | patient | صلاحياتي مع `active` |
| DELETE /access-grants/:id | patient | سحب الصلاحية فوراً |
| GET /access/patients | مقدم خدمة | المرضى الذين منحوني صلاحية فعّالة |
| GET /access/patients/:id/documents | مقدم خدمة | الوثائق المسموح بها فقط |
| GET /access/documents/:id/url | مقدم خدمة | رابط مؤقت إن وُجدت صلاحية، وإلا 404 `no_access` |
كل وثيقة في `GET /documents` تحمل `source`: `patient` أو `lab` أو `doctor`.

## الدور والإشعارات ورمز الحضور والوصفة الإلكترونية (الدفعة السابعة)
| GET /appointments/mine | patient | يضيف `checkin_code` و`ahead` (عدد من يسبقني لمواعيدي المؤكدة، وإلا null)؛ الانتظار التقريبي = ahead × 15 دقيقة |
|---|---|---|
| GET /appointments/checkin/:code | doctor, dentist, lab | معاينة موعد بالرمز (12 خانة) لمقدم الخدمة صاحب الموعد فقط |
| POST /appointments/checkin/:code | doctor, dentist, lab | تسجيل الحضور: يؤكد الموعد المعلّق ويدخله الطابور ويُشعر المريض |
| POST /appointments/:id/prescription | doctor, dentist | `{kind: prescription|lab_order, items:[{name,dose?,frequency?,duration?}], notes?}` بعد تأكيد الموعد أو انتهائه (409 `not_ready`) |
الطابور: مواعيد اليوم المؤكدة لمقدم الخدمة مرتبة بالأولوية ثم الوقت. إشعار `queue_near` عند تبقّي شخصين فأقل قبلك، و`queue_turn` عند صيرورتك الأول، مرة لكل مرحلة، ويُعاد الحساب عند أي تأكيد أو إنهاء أو إلغاء أو تغيير أولوية.
الوثائق الإلكترونية: `file_key` فارغ و`content` JSON، وتعيد المسارات (`/documents/:id/url` و`/shares/:token` و`/requests/inbox/:id` و`/access/documents/:id/url`) `url: null` مع `content`.

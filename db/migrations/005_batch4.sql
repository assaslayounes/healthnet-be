-- يمنع الحجز المزدوج على مستوى القاعدة (المواعيد الملغاة أو المنتهية تحرر الموعد)
ALTER TABLE appointments
  ADD COLUMN active_key VARCHAR(48) GENERATED ALWAYS AS
    (IF(status IN ('pending','confirmed'), CONCAT(provider_id,'-',DATE_FORMAT(scheduled_at,'%Y%m%d%H%i%S')), NULL)) STORED,
  ADD UNIQUE KEY uq_active_slot (active_key);

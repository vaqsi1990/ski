-- Track automated 24h WhatsApp reminder delivery to prevent duplicate sends
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "whatsappReminderSentAt" TIMESTAMP(6);
ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "whatsappReminderSentAt" TIMESTAMP(6);

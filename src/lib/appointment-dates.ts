export function appointmentDay(value: Date) {
  return value.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
}

export function appointmentDayAfter(date: string, days: number) {
  const instant = new Date(date + "T12:00:00Z");
  instant.setUTCDate(instant.getUTCDate() + days);
  return instant.toISOString().slice(0, 10);
}

export function inAppointmentPeriod(
  start: string | null,
  period: string,
  from: string,
  to: string,
  now = new Date(),
) {
  if (period === "all") return true;
  if (!start) return false;
  const instant = new Date(start);
  const scheduledDay = appointmentDay(instant);
  if (period === "upcoming") return instant >= now;
  if (period === "past") return instant < now;
  if (period === "custom") return (!from || scheduledDay >= from) && (!to || scheduledDay <= to);
  const today = appointmentDay(now);
  return scheduledDay === (period === "tomorrow" ? appointmentDayAfter(today, 1) : today);
}

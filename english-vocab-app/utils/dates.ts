const DAY = 86_400_000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Calendar days from today to `date` (negative in the past). */
export function daysFromToday(date: string | Date): number {
  return Math.round((startOfDay(new Date(date)) - startOfDay(new Date())) / DAY);
}

/** "today", "tomorrow", "in 5 days", "in 3 weeks", "in 2 months" (past dates are "today"). */
export function inDaysLabel(date: string | Date): string {
  const days = daysFromToday(date);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  if (days < 14) return `in ${days} days`;
  if (days < 60) return `in ${Math.round(days / 7)} weeks`;
  return `in ${Math.round(days / 30)} months`;
}

/** "today", "yesterday", "3 days ago", … */
export function agoLabel(date: string | Date): string {
  const days = -daysFromToday(date);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

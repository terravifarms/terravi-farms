// Links that open WhatsApp or the email app with a message ready to send (FR-SAL-10, FR-SUM-10).
// Nothing is sent by the system itself: the person checks the message and presses send.

/** A phone number as WhatsApp wants it: digits only, with the country code. 024 123 4567 becomes 233241234567. */
export function waNumber(phone: string | null | undefined, country = '233'): string | null {
  if (!phone) return null;
  let d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = country + d.slice(1);
  return /^\d{9,15}$/.test(d) ? d : null;
}
/** Opens WhatsApp with the text. With no number, WhatsApp asks who to send it to. */
export const whatsappLink = (text: string, phone?: string | null) => {
  const n = waNumber(phone);
  return `https://wa.me/${n ?? ''}?text=${encodeURIComponent(text)}`;
};
export const emailLink = (to: string | null | undefined, subject: string, body: string) =>
  `mailto:${encodeURIComponent(to ?? '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

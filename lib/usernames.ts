// Staff sign in with a username. The system turns "ama" into ama@<STAFF_EMAIL_DOMAIN>; no email is sent to it.
const domain = () => process.env.STAFF_EMAIL_DOMAIN || 'staff.terravi.example';
export const toEmail = (u: string) => (u.includes('@') ? u : `${u}@${domain()}`).toLowerCase();

const USERNAME = /^[a-z0-9._-]{3,30}$/;
export const badName = (u: string) =>
  USERNAME.test(u) ? null : 'Username: 3 to 30 small letters or numbers, no spaces.';

const EMAIL_PLANILHAS_ROSELI = 'roseli@arconvenience.com';

export function isEmailPlanilhasRoseli(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === EMAIL_PLANILHAS_ROSELI;
}
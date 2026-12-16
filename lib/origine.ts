/** Une demande qui modifie des données doit venir d'une page du site, jamais d'un autre site (protection CSRF). */
export function memeOrigine(request: Request): boolean {
  const origine = request.headers.get("origin");
  const hote = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origine || !hote || !URL.canParse(origine)) return false;
  return new URL(origine).host === hote;
}

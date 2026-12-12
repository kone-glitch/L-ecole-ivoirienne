export class CorpsTropVolumineux extends Error {
  constructor() {
    super("REQUEST_BODY_TOO_LARGE");
    this.name = "CorpsTropVolumineux";
  }
}

/** Lit un corps HTTP avec une limite réelle, y compris sans Content-Length. */
export async function lireCorpsLimite(request: Request, limiteOctets: number) {
  const annonce = request.headers.get("content-length");
  if (annonce !== null) {
    if (!/^\d+$/.test(annonce) || Number(annonce) > limiteOctets) {
      throw new CorpsTropVolumineux();
    }
  }

  if (!request.body) return "";

  const lecteur = request.body.getReader();
  const morceaux: Uint8Array[] = [];
  let taille = 0;

  try {
    while (true) {
      const { done, value } = await lecteur.read();
      if (done) break;
      taille += value.byteLength;
      if (taille > limiteOctets) {
        await lecteur.cancel();
        throw new CorpsTropVolumineux();
      }
      morceaux.push(value);
    }
  } finally {
    lecteur.releaseLock();
  }

  const corps = new Uint8Array(taille);
  let position = 0;
  for (const morceau of morceaux) {
    corps.set(morceau, position);
    position += morceau.byteLength;
  }
  return new TextDecoder().decode(corps);
}

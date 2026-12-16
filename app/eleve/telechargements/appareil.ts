// Copies et cours gardés dans le navigateur de l'élève (IndexedDB). Rien n'est envoyé au serveur.
export type CopieLocale = { cle: string; eleve: string; id: string; titre: string; fichier: string; le: string;
  matiere?: string; numero?: number | null; lecon?: string;
  /** Absent : copie corrigée. */ genre?: "cours" | "ressource" };

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, non) => {
    const demande = indexedDB.open("lei-copies", 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore("copies", { keyPath: "cle" });
    demande.onsuccess = () => ok(demande.result);
    demande.onerror = () => non(demande.error);
  });
}

async function agir<T>(mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await ouvrir();
  try {
    return await new Promise<T>((ok, non) => {
      const transaction = base.transaction("copies", mode);
      const demande = action(transaction.objectStore("copies"));
      transaction.oncomplete = () => ok(demande.result);
      transaction.onerror = transaction.onabort = () => non(transaction.error);
    });
  } finally {
    base.close();
  }
}

export const garder = (c: Omit<CopieLocale, "cle" | "le">) =>
  agir("readwrite", (s) => s.put({ ...c, cle: `${c.eleve}:${c.id}`, le: new Date().toISOString() }));
export const effacer = (cle: string) => agir("readwrite", (s) => s.delete(cle));
/** Un téléphone peut servir à plusieurs élèves : chacun ne voit que ses copies. */
export const lister = async (eleve: string) =>
  ((await agir("readonly", (s) => s.getAll())) as CopieLocale[]).filter((c) => c.eleve === eleve).sort((a, b) => b.le.localeCompare(a.le));

export function enregistrerFichier(titre: string, fichier: string) {
  const adresse = URL.createObjectURL(new Blob([fichier], { type: "text/html;charset=utf-8" }));
  const nom = titre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 _-]/g, "").trim().replace(/\s+/g, "_").slice(0, 80);
  const lien = document.createElement("a");
  lien.href = adresse;
  lien.download = `${nom || "sujet"}.html`;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000);
}

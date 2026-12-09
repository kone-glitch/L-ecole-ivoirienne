const COULEURS = [
  { nom: "Papier", hex: "#FAFBFD" },
  { nom: "Encre", hex: "#14213D" },
  { nom: "Réglure", hex: "#C9D8EE" },
  { nom: "Stylo rouge", hex: "#D7263D" },
  { nom: "Orange", hex: "#F77F00" },
  { nom: "Vert", hex: "#0B7A4B" },
];

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <h1 className="text-3xl font-bold">Contrôle du nouveau style</h1>
      <p className="mt-2 max-w-prose text-slate-600">
        Page temporaire pour vérifier les couleurs, les polices et la page de cahier. Elle sera supprimée.
      </p>

      <h2 className="mt-10 text-xl font-bold">Couleurs</h2>
      <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
        {COULEURS.map((c) => (
          <div key={c.hex}>
            <div className="h-14 rounded-lg border border-slate-200" style={{ background: c.hex }} />
            <p className="mt-1 text-sm font-bold">{c.nom}</p>
            <p className="text-xs text-slate-500">{c.hex}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-10 text-xl font-bold">Boutons et pastilles</h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-primaire">Créer un compte</button>
        <button className="btn btn-orange">Payer avec Orange Money</button>
        <button className="btn btn-contour">Me connecter</button>
        <span className="puce puce-vert">Publié</span>
        <span className="puce puce-orange">En attente</span>
        <span className="puce puce-rouge">Échoué</span>
        <span className="puce puce-gris">Masqué</span>
      </div>

      <h2 className="mt-10 text-xl font-bold">Messages</h2>
      <div className="mt-3 flex flex-col gap-3">
        <p className="rounded bg-emerald-50 p-3 text-emerald-700">Paiement confirmé. Ton abonnement est activé.</p>
        <p className="rounded bg-orange-50 p-3 text-orange-800">Ton abonnement expire dans 3 jours.</p>
        <p className="rounded bg-red-50 p-3 text-red-700">Identifiants incorrects.</p>
        <button className="w-fit rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white">Ancien bouton orange</button>
      </div>

      <h2 className="mt-10 text-xl font-bold">Page de cahier</h2>
      <div className="cahier mt-3 rounded-lg border border-slate-200 py-8">
        <div className="cahier-texte">
          <p className="text-sm text-slate-600">Exemple d'échange avec le tuteur</p>
          <p className="mt-3 font-bold">Résoudre x² − 5x + 6 = 0</p>
          <p className="mt-2">Étape 1 : on calcule le discriminant. Δ = (−5)² − 4 × 1 × 6 = 1.</p>
          <p className="mt-2">
            Étape 2 : Δ est positif, donc il y a deux solutions : x = 2 et x = 3.{" "}
            <span className="stylo-rouge">✓ Bien !</span>
          </p>
          <p className="mt-4 border-l-4 border-stylo pl-3">
            <span className="stylo-rouge">À toi :</span> résous x² − 7x + 12 = 0.
          </p>
        </div>
      </div>
    </main>
  );
}

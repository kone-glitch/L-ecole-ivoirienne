import { numeroLocalWhatsAppExamen } from "@/lib/examen-whatsapp";

export default function NumeroWhatsApp({ lien, champ }: { lien: string; champ: string }) {
  const local = numeroLocalWhatsAppExamen(lien);
  return <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
    Numéro WhatsApp pour recevoir les copies
    <span className="flex items-center gap-2">
      <span aria-hidden="true">+225</span>
      <input type="tel" name="numero" inputMode="tel" required={!lien} defaultValue={local}
        placeholder="10 chiffres" maxLength={25} aria-label="Numéro WhatsApp ivoirien après +225" className={champ} />
    </span>
    <span className="font-normal text-slate-600">
      Les copies arrivent en message privé. {lien && !local ? "Laissez le champ vide pour conserver le lien actuel." : "Le préfixe +225 est ajouté automatiquement."}
    </span>
  </label>;
}

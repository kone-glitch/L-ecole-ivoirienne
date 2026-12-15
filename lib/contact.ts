// Contact public de L'École Ivoirienne (affiché aux visiteurs)
export const WHATSAPP_NUMERO = "2250508123533";
export const WHATSAPP_AFFICHE = "+225 05 08 12 35 33";
export const WHATSAPP_MESSAGE = "Bonjour, je souhaite plus d’informations sur L’École Ivoirienne.";

export function lienWhatsApp(message = WHATSAPP_MESSAGE) {
  return `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(message)}`;
}

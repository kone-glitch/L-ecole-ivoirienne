import assert from "node:assert/strict";
import test from "node:test";
import { lienWhatsAppExamen, numeroLocalWhatsAppExamen } from "../lib/examen-whatsapp.ts";

test("le dépôt WhatsApp reçoit le préfixe ivoirien sans écraser un lien existant", () => {
  const numero = "0100000000";
  const lien = "https://wa.me/2250100000000";
  assert.equal(lienWhatsAppExamen(numero), lien);
  assert.equal(lienWhatsAppExamen("+225 01 00 00 00 00"), lien);
  assert.equal(lienWhatsAppExamen("00225-01-00-00-00-00"), lien);
  assert.equal(numeroLocalWhatsAppExamen(lien), numero);
  assert.equal(lienWhatsAppExamen("https://chat.whatsapp.com/abcdefghijk?mode=test"), "https://chat.whatsapp.com/abcdefghijk");
  assert.equal(lienWhatsAppExamen("https://wa.me/33700000000"), "https://wa.me/33700000000");
  for (const invalide of ["", "123", "+33 07 00 00 00 00", "https://wa.me@inadmissible.org/2250100000000"]) {
    assert.equal(lienWhatsAppExamen(invalide), null);
  }
});

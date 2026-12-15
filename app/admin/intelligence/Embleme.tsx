import {
  Atom, BarChart3, BookOpen, Compass, Crown, Feather, GraduationCap, HeartPulse, Languages, Landmark,
  LifeBuoy, Megaphone, Network, Newspaper, Presentation, Scale, School, Shield, ShieldAlert, Star, Swords,
  Telescope, Wallet, Wrench, BellRing, Handshake, type LucideIcon,
} from "lucide-react";

const ICONES: Record<string, LucideIcon> = {
  x9: Crown, leader: Network, athena: BookOpen, newton: Atom, sofia: Feather, hermes: Languages, orion: Telescope,
  nova: Compass, victor: GraduationCap, educa: School, naya: HeartPulse, auguste: Landmark, titan: Shield,
  spartan: Swords, sophia: Presentation, justin: Scale, mercury: Newspaper, midas: Wallet, apollo: Megaphone,
  nexus: Handshake, sentinel: ShieldAlert, architect: Wrench, iris: BellRing, echo: LifeBuoy, data: BarChart3,
};

// Emblème d'un agent. Un agent ajouté plus tard reçoit une icône neutre et sa couleur enregistrée.
export default function Embleme({ id, couleur }: { id: string; couleur: string }) {
  const Icone = ICONES[id] ?? Star;
  return (
    <span className={`lei-embleme lei-embleme-${id}`} style={{ backgroundColor: couleur }} aria-hidden="true">
      <Icone size={22} strokeWidth={1.9} />
    </span>
  );
}

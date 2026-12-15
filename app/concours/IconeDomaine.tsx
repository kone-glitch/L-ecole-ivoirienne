import { BookOpen, ChartColumn, Cog, Cpu, GraduationCap, HeartPulse, Landmark, Palette, Scale, ShieldCheck, Sprout, Wrench } from "lucide-react";

const ICONES = {
  sante: HeartPulse, enseignement: GraduationCap, administration: Landmark, securite: ShieldCheck, statistique: ChartColumn,
  ingenierie: Cog, agriculture: Sprout, metiers: Wrench, numerique: Cpu, arts: Palette, justice: Scale, general: BookOpen,
};

export default function IconeDomaine({ nom, taille = 20 }: { nom: string; taille?: number }) {
  const Icone = ICONES[nom as keyof typeof ICONES] ?? BookOpen;
  return <Icone size={taille} aria-hidden="true" />;
}

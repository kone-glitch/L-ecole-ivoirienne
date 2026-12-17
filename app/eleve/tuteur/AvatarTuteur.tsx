import Image from "next/image";
import { initialesTuteur } from "@/lib/tuteurs";

export default function AvatarTuteur({
  nom,
  src,
  className = "",
}: {
  nom: string;
  src: string | null;
  className?: string;
}) {
  return (
    <span className={`student-tutor-avatar ${className}`.trim()} role="img" aria-label={`Avatar de ${nom}`}>
      {src ? <Image src={src} alt="" width={64} height={64} /> : <span aria-hidden="true">{initialesTuteur(nom)}</span>}
    </span>
  );
}



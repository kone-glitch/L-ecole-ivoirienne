import Image from "next/image";

/** Écusson de L’École Ivoirienne (décoratif : le nom est toujours écrit à côté). */
export default function MarqueEcole({ taille = 44 }: { taille?: number }) {
  return (
    <span className="site-brand-mark" aria-hidden="true" style={{ width: taille, height: taille, flexBasis: taille }}>
      <Image src="/logo-ecole.png" alt="" width={245} height={256} priority />
    </span>
  );
}

import Image from "next/image";

export default function LogoEcoleChat() {
  return (
    <aside className="student-chat-brand-card" aria-label="L’École Ivoirienne">
      <Image src="/logo-ecole.png" alt="" width={245} height={256} sizes="(max-width: 599px) 2.5rem, (max-width: 899px) 4rem, 5rem" />
    </aside>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Para teles con navegador: se escribe el código con el control remoto. */
export default function TvEnterCode() {
  const router = useRouter();
  const [code, setCode] = useState("");

  return (
    <main className="h-dvh w-full flex flex-col items-center justify-center text-center px-[4vw] gap-[2vw]">
      <h1 className="text-[4vw] font-black">
        ¿Quién es más probable<span className="text-amber-300">…</span>?
      </h1>
      <p className="text-[2vw] text-white/70">Pantalla para la TV · escribe el código de la sala</p>
      <form
        className="flex flex-col items-center gap-[2vw]"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 4) router.push(`/tv/${code}`);
        }}
      >
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4))}
          placeholder="ABCD"
          aria-label="Código de la sala"
          autoCapitalize="characters"
          className="input w-[32vw] text-center text-[6vw] font-black tracking-[0.3em] pl-[0.3em] uppercase py-[1vw]"
        />
        <button className="btn-primary text-[2.4vw] px-[4vw] py-[1vw]" disabled={code.length !== 4}>
          Mostrar en la TV
        </button>
      </form>
    </main>
  );
}

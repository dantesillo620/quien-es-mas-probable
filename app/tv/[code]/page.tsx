"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Suspense } from "react";

// Solo en el navegador: usa window y la API de Wake Lock
const TvScreen = dynamic(() => import("@/components/TvScreen"), { ssr: false });

function Screen() {
  const { code } = useParams<{ code: string }>();
  return <TvScreen code={code.toUpperCase()} />;
}

export default function TvPage() {
  return (
    <Suspense>
      <Screen />
    </Suspense>
  );
}

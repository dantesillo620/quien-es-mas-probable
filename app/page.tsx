"use client";

import dynamic from "next/dynamic";

// Se renderiza solo en el navegador porque usa localStorage y la URL actual
const App = dynamic(() => import("@/components/App"), { ssr: false });

export default function Page() {
  return <App />;
}

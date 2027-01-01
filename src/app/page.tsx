"use client";

import dynamic from "next/dynamic";

const App = dynamic(() => import("@/components/App"), {
  ssr: false,
  loading: () => <div className="h-screen grid place-items-center font-display text-3xl tracking-[0.4em] text-amber-hud">FRONTLINE</div>,
});

export default function Page() {
  return <App />;
}

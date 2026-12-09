"use client";

import { useRouter } from "next/navigation";
import { AirlockLoginPage } from "@/components/AirlockLoginPage";

export default function LoginPage() {
  const router = useRouter();
  return (
    <AirlockLoginPage
      onAuthenticated={() => {
        if (typeof window !== "undefined") {
          const next = new URLSearchParams(window.location.search).get("next") || "/";
          if (next.startsWith("/") && !next.startsWith("//")) {
            router.push(next);
            return;
          }
        }
        router.push("/");
      }}
    />
  );
}

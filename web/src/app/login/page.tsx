"use client";

import { useRouter } from "next/navigation";
import { AirlockLoginPage } from "@/components/AirlockLoginPage";

export default function LoginPage() {
  const router = useRouter();
  return <AirlockLoginPage onAuthenticated={() => router.push("/")} />;
}

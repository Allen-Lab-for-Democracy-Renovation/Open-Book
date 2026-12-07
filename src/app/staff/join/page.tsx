import { redirect } from "next/navigation";

// Admins and staff share one sign-in page.
export default function Page() {
  redirect("/login");
}

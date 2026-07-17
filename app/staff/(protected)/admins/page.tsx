import { redirect } from "next/navigation";

export default function LegacyAdminsPage() {
  redirect("/staff/employees");
}

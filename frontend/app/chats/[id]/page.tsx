import { redirect } from "next/navigation";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ message?: string }> }) {
  const { id } = await params;
  const { message } = await searchParams;
  redirect(`/chats?chat=${encodeURIComponent(id)}${message ? `&message=${encodeURIComponent(message)}` : ""}`);
}

import type { Metadata } from "next";

import { Workspace } from "@/components/Workspace";
import { isVideoId } from "@/lib/utils";

export const instant = false;

interface WatchPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: WatchPageProps): Promise<Metadata> {
  const { id } = await params;
  if (id === "pasted") return { title: "Pasted transcript" };
  if (isVideoId(id)) return { title: "Study workspace" };
  return { title: "Video not found" };
}

export default async function WatchPage({ params }: WatchPageProps) {
  const { id } = await params;
  return <Workspace key={id} routeId={id} />;
}

import { SharedBuild } from "../components/shared";
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedBuild token={token} />;
}

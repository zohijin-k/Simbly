import { notFound } from "next/navigation";
import { legal } from "../content";
export default async function Page({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const content = legal[page];
  if (!content) notFound();
  return (
    <main className="guide">
      <a href="/">SIMBLY</a>
      <h1>{content.title}</h1>
      <p>검토일: 2026-11-26 KST</p>
      {content.paragraphs.map((text, i) => (
        <p key={i}>{text}</p>
      ))}
      <nav aria-label="서비스 안내">
        {Object.entries(legal).map(([id, item]) => (
          <p key={id}>
            <a href={`/legal/${id}`}>{item.title}</a>
          </p>
        ))}
      </nav>
    </main>
  );
}

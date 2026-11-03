import { writingStore } from "../../../../lib/we-article/store";
import { errorResponse } from "../../../../lib/we-article/http";
import { ArticleError } from "../../../../lib/we-article/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// 配置入口沿用独立工作区的访问方式，不读取旧专题目录。
export async function GET() {
  try { return Response.json(writingStore().configuration.list(), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return errorResponse(error); }
}
// 删除配置并解除文章关联。
export async function DELETE(request: Request) {
  try {
    const { kind, id } = await request.json();
    if ((kind !== "account" && kind !== "topic") || typeof id !== "string" || !id) throw new ArticleError("请选择要删除的配置。", 400);
    writingStore().configuration.delete(kind, id);
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error); }
}

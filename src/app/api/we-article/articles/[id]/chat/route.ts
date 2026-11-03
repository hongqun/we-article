import { beginWriting } from "../../../../../../lib/we-article/writing-service";
import { articleId, chatSchema } from "../../../../../../lib/we-article/validation";
import { errorResponse } from "../../../../../../lib/we-article/http";
import type { StreamEvent } from "../../../../../../lib/we-article/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = articleId.parse((await context.params).id);
    const input = chatSchema.parse(await request.json());
    const run = beginWriting(id, input.instruction);
    const abort = new AbortController();
    let disconnected = false;
    const disconnect = () => { disconnected = true; abort.abort(); };
    request.signal.addEventListener("abort", disconnect, { once: true });
    if (request.signal.aborted) disconnect();
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: StreamEvent) => {
          if (!disconnected) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        const timeout = setTimeout(() => abort.abort(), 180000);
        try {
          send({ type: "accepted", article: run.article });
          const result = await run.execute(abort.signal, message => send({ type: "status", message }),
            text => send({ type: "reasoning", text }));
          send({ type: "reply", text: result.reply });
          send({ type: "done", article: result.article });
        } catch (error) {
          // 记录文章与异常摘要，不把完整模型请求或配置写入日志。
          console.error("写作生成失败", { articleId: id, aborted: abort.signal.aborted,
            name: error instanceof Error ? error.name : "UnknownError",
            message: error instanceof Error ? error.message : "未知异常",
            cause: error instanceof Error && error.cause instanceof Error ? error.cause.message : undefined });
          send({ type: "error", message: abort.signal.aborted
            ? "本次生成已超时或中断，原稿与输入已保留。请稍后重试。"
            : "模型调用未完成，原稿与输入已保留。请稍后重试；持续失败时请检查模型服务连接。" });
        } finally {
          clearTimeout(timeout);
          request.signal.removeEventListener("abort", disconnect);
          if (!disconnected) controller.close();
        }
      },
      cancel() { disconnect(); },
    });
    return new Response(stream, { headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform",
    } });
  } catch (error) { return errorResponse(error); }
}

import { anthropic } from "@ai-sdk/anthropic"
import { google } from "@ai-sdk/google"
import { openai } from "@ai-sdk/openai"
import { auth } from "@clerk/nextjs/server"
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai"

const models = {
  "anthropic/claude-opus-5-5": anthropic("claude-opus-5-5"),
  "openai/gpt-6.2-sol": openai("gpt-6.2-sol"),
  "google/gemini-pro-latest": google("gemini-pro-latest"),
}

type ModelId = keyof typeof models

const defaultModel: ModelId = "anthropic/claude-opus-5-5"

export async function POST(req: Request) {
  const { userId } = await auth()
  if (!userId) return new Response("Unauthorized", { status: 401 })

  const {
    messages,
    model = defaultModel,
  }: { messages: UIMessage[]; model?: string } = await req.json()

  if (!Object.hasOwn(models, model)) {
    return new Response(`Unknown model: ${model}`, { status: 400 })
  }

  const result = streamText({
    model: models[model as ModelId],
    messages: await convertToModelMessages(messages),
  })

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  })
}

"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Image from "next/image"
import { useChat } from "@ai-sdk/react"
import type { ChatSessionPersistedState } from "@trigger.dev/sdk/chat"
import { useTriggerChatTransport } from "@trigger.dev/sdk/chat/react"
import {
  APICallError,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type DynamicToolUIPart,
  type ToolUIPart,
  type UIMessage,
} from "ai"
import { CheckIcon, MinusIcon, XIcon } from "lucide-react"
import { Streamdown } from "streamdown"

import { ChatComposer } from "@/components/chat-composer"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireError,
  QuestionnaireItem,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire"
import { Spinner } from "@/components/ui/spinner"
import { mintChatAccessToken, startChatSession } from "@/lib/games/chat-actions"
import type { AskPlayerUITool } from "@/lib/games/tools"
import { defaultGameModel, type GameModelId } from "@/lib/model-catalog"
import type { gameChat } from "@/trigger/chat"

// How long to wait for any sign of a reply before giving up. Once text or
// reasoning is streaming there is no limit, so long replies and reasoning
// models that think for a while still finish.
const FIRST_OUTPUT_TIMEOUT_MS = 30_000

function hasText(message: UIMessage) {
  return message.parts.some((part) => part.type === "text" && part.text)
}

// Text and tool calls are shown in the reply; reasoning alone is not.
function hasVisibleContent(message: UIMessage) {
  return hasText(message) || message.parts.some(isToolUIPart)
}

// Reasoning parts arrive while a reasoning model thinks, and tool parts while
// it works on the game's files, both before any text.
function hasOutput(message: UIMessage) {
  return (
    hasText(message) ||
    message.parts.some((p) => p.type === "reasoning" || isToolUIPart(p))
  )
}

const GENERIC_ERROR = "Something went wrong. Please try again."

// Stream errors carry the route's own readable text. A 5xx response body may be
// an HTML error page, so fall back to a generic message for those.
function errorText(error: Error) {
  if (APICallError.isInstance(error) && (error.statusCode ?? 500) >= 500) {
    return GENERIC_ERROR
  }
  return error.message || GENERIC_ERROR
}

function MessageText({ message }: { message: UIMessage }) {
  return message.parts.map((part, index) =>
    part.type === "text" ? <span key={index}>{part.text}</span> : null
  )
}

type ToolPart = ToolUIPart | DynamicToolUIPart
type ToolCallState = "active" | "done" | "failed"

// Labels for the game's file tools (lib/games/tools.ts), by state.
const TOOL_LABELS: Record<
  string,
  Record<ToolCallState, (path?: string) => string>
> = {
  list_files: {
    active: () => "Listing files",
    done: () => "Listed files",
    failed: () => "Couldn't list files",
  },
  read_file: {
    active: (path) => `Reading ${path ?? "a file"}`,
    done: (path) => `Read ${path ?? "a file"}`,
    failed: (path) => `Couldn't read ${path ?? "a file"}`,
  },
  write_file: {
    active: (path) => `Writing ${path ?? "a file"}`,
    done: (path) => `Wrote ${path ?? "a file"}`,
    failed: (path) => `Couldn't write ${path ?? "a file"}`,
  },
  replace_text: {
    active: (path) => `Editing ${path ?? "a file"}`,
    done: (path) => `Edited ${path ?? "a file"}`,
    failed: (path) => `Couldn't edit ${path ?? "a file"}`,
  },
}

// A call left unfinished by a stopped or failed reply never completes, so it
// only counts as active while its reply is still streaming.
function toolCallState(part: ToolPart, isStreaming: boolean): ToolCallState {
  switch (part.state) {
    case "output-available":
      return "done"
    case "output-error":
    case "output-denied":
      return "failed"
    default:
      return isStreaming ? "active" : "failed"
  }
}

function toolPath(part: ToolPart) {
  // Input is partial while it streams, so the path may not be there yet.
  const input = part.input as { path?: unknown } | undefined
  return typeof input?.path === "string" ? input.path : undefined
}

function toolLabel(part: ToolPart, state: ToolCallState) {
  const name = getToolName(part)
  const label = TOOL_LABELS[name]?.[state](toolPath(part))
  if (label) return label
  if (state === "active") return `Running ${name}`
  return state === "done" ? `Ran ${name}` : `${name} failed`
}

// Back-to-back calls to the same tool on the same path, ending the same way,
// share one marker with a count: a model often edits one file in several
// small steps. Failed calls keep a marker each, so every error stays visible.
type ToolCallGroup = {
  parts: ToolPart[]
  state: ToolCallState
}

function ToolCallMarker({ group }: { group: ToolCallGroup }) {
  const { parts, state } = group
  const last = parts.at(-1)!
  return (
    <Marker data-state={state}>
      <MarkerIcon>
        {state === "active" ? (
          <Spinner />
        ) : state === "done" ? (
          <CheckIcon />
        ) : (
          <XIcon className="text-destructive" />
        )}
      </MarkerIcon>
      <MarkerContent>
        {toolLabel(last, state)}
        {parts.length > 1 ? (
          <span className="tabular-nums opacity-70"> ×{parts.length}</span>
        ) : null}
        {last.state === "output-error" && last.errorText
          ? `: ${last.errorText}`
          : null}
      </MarkerContent>
    </Marker>
  )
}

// ask_player (lib/games/tools.ts) has no execute: the player answers it here,
// and the answer goes back to the agent as the call's output.
type AskPlayerPart = ToolUIPart<{ ask_player: AskPlayerUITool }>
type AskPlayerAnswer = AskPlayerUITool["output"]

function isAskPlayerPart(part: ToolPart): part is AskPlayerPart {
  return part.type === "tool-ask_player"
}

// The choice inputs submit under this name.
const ANSWER_FIELD = "answer"

function PlayerQuestionForm({
  part,
  disabled,
  onAnswer,
}: {
  part: AskPlayerPart & { state: "input-available" }
  disabled: boolean
  onAnswer: (answer: AskPlayerAnswer) => void
}) {
  const { question, options } = part.input
  return (
    <Questionnaire
      shortcuts="numbers"
      className="rounded-xl border p-4"
      onSubmit={(event) => {
        event.preventDefault()
        const id = new FormData(event.currentTarget).get(ANSWER_FIELD)
        const option = options.find((option) => option.id === id)
        if (option) onAnswer({ id: option.id, label: option.label })
      }}
    >
      <QuestionnaireItem name={ANSWER_FIELD} required disabled={disabled}>
        <QuestionnaireTitle>{question}</QuestionnaireTitle>
        <QuestionnaireChoices>
          {options.map((option) => (
            <QuestionnaireChoice key={option.id} value={option.id}>
              <span className="font-medium">{option.label}</span>
              <QuestionnaireChoiceDescription>
                {option.description}
              </QuestionnaireChoiceDescription>
            </QuestionnaireChoice>
          ))}
        </QuestionnaireChoices>
        <QuestionnaireError />
      </QuestionnaireItem>
      <QuestionnaireActions>
        <QuestionnaireSubmit disabled={disabled}>Answer</QuestionnaireSubmit>
      </QuestionnaireActions>
    </Questionnaire>
  )
}

// A question can be answered only while it ends the thread: once the player
// sends a message instead, the agent drops the unanswered call.
function PlayerQuestion({
  part,
  isStreaming,
  disabled,
  onAnswer,
}: {
  part: AskPlayerPart
  isStreaming: boolean
  disabled: boolean
  onAnswer?: (answer: AskPlayerAnswer) => void
}) {
  // Input is partial while it streams, so the question may not be there yet.
  const question = part.input?.question
  switch (part.state) {
    case "output-available":
      return (
        <Marker data-state="done">
          <MarkerIcon>
            <CheckIcon />
          </MarkerIcon>
          <MarkerContent>
            {question}{" "}
            <span className="font-medium text-foreground">
              {part.output.label}
            </span>
          </MarkerContent>
        </Marker>
      )
    case "input-available":
      if (onAnswer) {
        return (
          <PlayerQuestionForm
            part={part}
            disabled={disabled}
            onAnswer={onAnswer}
          />
        )
      }
      break
    case "input-streaming":
      if (isStreaming) {
        return (
          <Marker data-state="active">
            <MarkerIcon>
              <Spinner />
            </MarkerIcon>
            <MarkerContent>Writing a question</MarkerContent>
          </Marker>
        )
      }
      break
    case "output-error":
      return (
        <Marker data-state="failed">
          <MarkerIcon>
            <XIcon className="text-destructive" />
          </MarkerIcon>
          <MarkerContent>
            Couldn&apos;t ask a question
            {part.errorText ? `: ${part.errorText}` : null}
          </MarkerContent>
        </Marker>
      )
  }
  // Left unanswered: the player moved on, or the reply stopped mid-question.
  return (
    <Marker data-state="skipped">
      <MarkerIcon>
        <MinusIcon />
      </MarkerIcon>
      <MarkerContent>
        {question ? `Not answered: ${question}` : "Question not asked"}
      </MarkerContent>
    </Marker>
  )
}

type ReplyItem =
  | { kind: "text"; key: string; text: string }
  | { kind: "tools"; key: string; group: ToolCallGroup }
  | { kind: "question"; key: string; part: AskPlayerPart }

// Only text and tool calls are shown, so reasoning and step boundaries
// between two calls don't keep them apart.
function toReplyItems(message: UIMessage, isStreaming: boolean) {
  const items: ReplyItem[] = []
  message.parts.forEach((part, index) => {
    if (part.type === "text") {
      if (part.text)
        items.push({ kind: "text", key: `text-${index}`, text: part.text })
      return
    }
    if (!isToolUIPart(part)) return
    // Questions stand alone, never grouped with tool calls.
    if (isAskPlayerPart(part)) {
      items.push({ kind: "question", key: part.toolCallId, part })
      return
    }
    const state = toolCallState(part, isStreaming)
    const previous = items.at(-1)
    if (
      state !== "failed" &&
      previous?.kind === "tools" &&
      previous.group.state === state &&
      getToolName(previous.group.parts[0]) === getToolName(part) &&
      toolPath(previous.group.parts[0]) === toolPath(part)
    ) {
      previous.group.parts.push(part)
      return
    }
    // Keyed by the first call, so a group keeps its row as it grows.
    items.push({
      kind: "tools",
      key: part.toolCallId,
      group: { parts: [part], state },
    })
  })
  return items
}

// Replies are markdown, with tool call markers in the order the model made
// them. Streamdown also copes with markdown cut off mid-stream.
function AssistantParts({
  message,
  isStreaming,
  isBusy,
  onAnswer,
}: {
  message: UIMessage
  isStreaming: boolean
  isBusy: boolean
  // Given only for the newest reply, whose questions are still open.
  onAnswer?: (toolCallId: string, answer: AskPlayerAnswer) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      {toReplyItems(message, isStreaming).map((item) => {
        switch (item.kind) {
          case "text":
            return (
              <Streamdown key={item.key} isAnimating={isStreaming}>
                {item.text}
              </Streamdown>
            )
          case "tools":
            return <ToolCallMarker key={item.key} group={item.group} />
          case "question":
            return (
              <PlayerQuestion
                key={item.key}
                part={item.part}
                isStreaming={isStreaming}
                disabled={isBusy}
                onAnswer={
                  onAnswer &&
                  ((answer) => onAnswer(item.part.toolCallId, answer))
                }
              />
            )
        }
      })}
    </div>
  )
}

function AssistantMessage({ children }: { children: React.ReactNode }) {
  return (
    <Message>
      <MessageAvatar className="size-8 self-start rounded-lg bg-transparent">
        <Image src="/logo.svg" alt="" width={32} height={32} />
      </MessageAvatar>
      <MessageContent>
        <Bubble variant="ghost">
          <BubbleContent>{children}</BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  )
}

// What identifies a part across copies of a message: a tool call by its id, as
// its state moves on; text by its words.
function partKey(part: UIMessage["parts"][number]) {
  if (isToolUIPart(part)) return `tool:${part.toolCallId}`
  if (part.type === "text" || part.type === "reasoning") {
    return `${part.type}:${part.text}`
  }
  return part.type
}

function startsWithParts(message: UIMessage, prefix: UIMessage) {
  return (
    message.parts.length >= prefix.parts.length &&
    prefix.parts.every(
      (part, index) => partKey(part) === partKey(message.parts[index])
    )
  )
}

// A reply that goes on after the player answers a question keeps the id of the
// message that asked. When a reload resumes it, the AI SDK starts that message
// over from what the stream sends, which is only the part after the answer, so
// the question and everything before it would vanish. The stored message goes
// back in front of what the stream adds.
function useResumedReply(
  messages: UIMessage[],
  initialMessages: UIMessage[] | undefined
) {
  const [stored] = useState(() => {
    const last = initialMessages?.at(-1)
    return last?.role === "assistant" ? last : undefined
  })
  return useMemo(() => {
    if (!stored) return messages
    return messages.map((message) =>
      message.id !== stored.id || startsWithParts(message, stored)
        ? message
        : { ...message, parts: [...stored.parts, ...message.parts] }
    )
  }, [messages, stored])
}

export function ChatThread({
  gameId,
  initialMessages,
  initialSession,
  availableModels,
  initialModel,
  onTurnFinish,
  onStepStart,
}: {
  gameId: string
  initialMessages: UIMessage[]
  initialSession?: ChatSessionPersistedState
  availableModels: readonly GameModelId[]
  initialModel?: GameModelId
  // Called when a reply ends, however it ends, so the preview can reload.
  onTurnFinish?: () => void
  // Called when the reply starts another model step. The agent charges each
  // step before the next one starts, so the balance can be re-read here.
  onStepStart?: () => void
}) {
  const [value, setValue] = useState("")
  const [model, setModel] = useState<GameModelId>(
    initialModel && availableModels.includes(initialModel)
      ? initialModel
      : availableModels.includes(defaultGameModel)
        ? defaultGameModel
        : (availableModels[0] ?? defaultGameModel)
  )
  const [timeoutError, setTimeoutError] = useState<string>()
  // The agent keeps the thread, so the transport sends only the new message.
  // The picked model goes with every turn as client data.
  const transport = useTriggerChatTransport<typeof gameChat>({
    task: "game-chat",
    accessToken: ({ chatId }) => mintChatAccessToken(chatId),
    // An org out of credits gets no session; throwing here puts the reason
    // in the chat's error, like any failed reply.
    startSession: async ({ chatId, clientData }) => {
      const result = await startChatSession({ chatId, clientData })
      if ("error" in result) throw new Error(result.error)
      return result
    },
    clientData: { model },
    sessions: initialSession ? { [gameId]: initialSession } : undefined,
  })
  const {
    messages: chatMessages,
    sendMessage,
    regenerate,
    addToolOutput,
    status,
    error,
    stop,
  } = useChat({
    id: gameId,
    messages: initialMessages,
    transport,
    // Reconnect to a reply that was still streaming when the page loaded.
    resume: initialSession !== undefined,
    // A reply that asked the player continues once every question has an
    // answer.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    // A stopped or failed reply may still have written files, so every end
    // of a turn counts.
    onFinish: () => onTurnFinish?.(),
  })

  // A new game opens with the user's prompt and no reply yet, so ask for one.
  // Deferred so Strict Mode's mount-unmount-mount in development sends it once:
  // the first mount's request would be cancelled by useChat stopping the chat
  // on unmount, so the cleanup cancels it before it starts.
  // Once a session exists the first reply is already under way, and `resume`
  // picks it up instead.
  useEffect(() => {
    if (initialMessages.at(-1)?.role !== "user" || initialSession) return
    const timer = setTimeout(() => regenerate())
    return () => clearTimeout(timer)
    // Only on mount: later replies are sent from the composer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const messages = useResumedReply(
    chatMessages,
    initialSession ? initialMessages : undefined
  )

  // Busy until the assistant's reply has text or a tool call in it.
  const lastMessage = messages.at(-1)
  const isBusy = status === "submitted" || status === "streaming"
  const isWaiting =
    isBusy &&
    !(lastMessage?.role === "assistant" && hasVisibleContent(lastMessage))

  // Count the streaming reply's steps; each new one means the one before it
  // has ended and been charged.
  const stepCount =
    status === "streaming" && lastMessage?.role === "assistant"
      ? lastMessage.parts.filter((part) => part.type === "step-start").length
      : 0
  useEffect(() => {
    if (stepCount > 1) onStepStart?.()
  }, [stepCount, onStepStart])

  // useChat's stop() doesn't reach the agent after a resume, so stop the reply
  // there too. The agent keeps its run alive for the next message.
  const stopReply = useCallback(() => {
    stop()
    void transport.stopGeneration(gameId)
  }, [stop, transport, gameId])

  // The answer becomes the ask_player call's output; sendAutomaticallyWhen
  // then sends it, and the agent carries on with the same reply.
  const answerQuestion = useCallback(
    (toolCallId: string, answer: AskPlayerAnswer) => {
      setTimeoutError(undefined)
      void addToolOutput({ tool: "ask_player", toolCallId, output: answer })
    },
    [addToolOutput]
  )

  // The timeout only covers silence: a model that is thinking is still working,
  // even though the "Thinking…" row stays up until its first words.
  const isSilent =
    isBusy && !(lastMessage?.role === "assistant" && hasOutput(lastMessage))

  useEffect(() => {
    if (!isSilent) return
    const timer = setTimeout(() => {
      stopReply()
      setTimeoutError(
        `The model didn't respond in ${FIRST_OUTPUT_TIMEOUT_MS / 1000} seconds. It may be busy, so try another model.`
      )
    }, FIRST_OUTPUT_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [isSilent, stopReply])

  // A reply shares one row with the "Thinking…" placeholder before it, keyed by
  // the user message it answers. Swapping one row for another makes the
  // scroller re-pin to an older user message, collapsing the space under the
  // newest one, so the row must stay mounted when the first words arrive.
  const rows: React.ReactNode[] = []
  let lastUserId: string | undefined
  for (const message of messages) {
    if (message.role === "user") {
      lastUserId = message.id
      rows.push(
        <MessageScrollerItem
          key={message.id}
          messageId={message.id}
          scrollAnchor
        >
          <Message align="end">
            <MessageContent>
              <Bubble variant="secondary" align="end">
                <BubbleContent>
                  <MessageText message={message} />
                </BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
        </MessageScrollerItem>
      )
    } else if (hasVisibleContent(message)) {
      rows.push(
        <MessageScrollerItem
          key={lastUserId ? `reply-${lastUserId}` : message.id}
          messageId={message.id}
        >
          <AssistantMessage>
            <AssistantParts
              message={message}
              isStreaming={isBusy && message === lastMessage}
              isBusy={isBusy}
              onAnswer={message === lastMessage ? answerQuestion : undefined}
            />
          </AssistantMessage>
        </MessageScrollerItem>
      )
    }
    // Replies with nothing to show yet are the thinking row below.
  }
  if (isWaiting) {
    rows.push(
      <MessageScrollerItem
        key={lastUserId ? `reply-${lastUserId}` : "thinking"}
        messageId="thinking"
      >
        <AssistantMessage>
          <span className="flex items-center gap-2 text-muted-foreground">
            <Spinner />
            Thinking…
          </span>
        </AssistantMessage>
      </MessageScrollerItem>
    )
  }

  return (
    <MessageScrollerProvider defaultScrollPosition="end">
      <div className="flex h-full flex-col">
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-2xl px-4 py-8">
              {rows}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
        <div className="mx-auto w-full max-w-2xl px-4 pb-8">
          <ChatComposer
            value={value}
            onValueChange={setValue}
            onSubmit={(text) => {
              setTimeoutError(undefined)
              sendMessage({ text })
              setValue("")
            }}
            isGenerating={isBusy}
            onStop={stopReply}
            error={timeoutError ?? (error ? errorText(error) : undefined)}
            placeholder="Ask for a change..."
            modelId={model}
            onModelChange={(modelId) => {
              setModel(modelId)
              // The pick lives in the URL, as createGame set it, so a reload
              // keeps it. No database: it's a per-tab preference.
              const url = new URL(window.location.href)
              url.searchParams.set("model", modelId)
              window.history.replaceState(null, "", url)
            }}
            availableModels={availableModels}
          />
        </div>
      </div>
    </MessageScrollerProvider>
  )
}

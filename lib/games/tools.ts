import path from "node:path"

import {
  NotFoundError,
  PayloadTooLargeError,
  type Sandbox,
} from "@daytona/sdk/v2"
import { tool, type InferUITool } from "ai"
import { z } from "zod"

import { GAME_DIR, getGameSandbox } from "@/lib/daytona/utils"

// Largest file read_file returns. Game files are hand-written source; anything
// bigger is an asset the model has no use reading.
const MAX_READ_BYTES = 256 * 1024
// How deep list_files descends below the directory it lists.
const LIST_DEPTH = 8

// A failure the model can act on: a bad path, a missing file, text that
// didn't match. Its message is safe to show in the chat, so the chat's
// onError passes it through instead of the generic text.
export class GameToolError extends Error {}

// Resolves a path the model gave, relative to the game directory, to an
// absolute one inside it. Absolute paths and `..` that leave the directory
// are refused. The tools can't create symlinks (they only write regular
// files), so a lexical check is enough to keep them inside.
function resolveGamePath(input: string) {
  const resolved = path.posix.resolve(GAME_DIR, input)
  if (resolved !== GAME_DIR && !resolved.startsWith(`${GAME_DIR}/`)) {
    throw new GameToolError(`${input} is outside the game directory`)
  }
  return resolved
}

function resolveGameFilePath(input: string) {
  const resolved = resolveGamePath(input)
  if (resolved === GAME_DIR) {
    throw new GameToolError("Give a file path, not the game directory")
  }
  return resolved
}

// Paths go back to the model relative to the game directory, as it gave them.
function toGamePath(absolute: string) {
  return path.posix.relative(GAME_DIR, absolute) || "."
}

async function readGameFile(sandbox: Sandbox, file: string) {
  try {
    return await sandbox.fs.readText(file, { maxResponseBytes: MAX_READ_BYTES })
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new GameToolError(`${toGamePath(file)} does not exist`)
    }
    if (error instanceof PayloadTooLargeError) {
      throw new GameToolError(
        `${toGamePath(file)} is larger than ${MAX_READ_BYTES / 1024} KB`
      )
    }
    throw error
  }
}

// The parts of a game worth asking the player about. The model names one
// before it writes the question, so each question stays on a single area.
const GAME_DIMENSIONS = [
  "loop",
  "goal",
  "controls",
  "world",
  "look",
  "feel",
  "sound",
  "difficulty",
] as const

// Human in the loop: no execute, so the turn ends on the call and the player
// answers it in the chat, which sends the chosen option back as the output.
const askPlayer = tool({
  description:
    "Ask the player one multiple-choice question about the game, when their answer would change what you build. Pick the area first, then write the question and 2-4 distinct options. The turn pauses until they answer.",
  inputSchema: z.object({
    dimension: z
      .enum(GAME_DIMENSIONS)
      .describe(
        "The area the question is about: loop (what the player does over and over), goal (how they win or score), controls, world (setting and story), look (visual style), feel (pace, mood, game feel), sound, difficulty."
      ),
    question: z.string().describe("The question, in one short sentence."),
    options: z
      .array(
        z.object({
          id: z.string().describe("Short, unique id, e.g. 'endless'."),
          label: z.string().describe("A few words the player picks."),
          description: z
            .string()
            .describe("One sentence on what this choice means for the game."),
        })
      )
      .min(2)
      .max(4),
  }),
  outputSchema: z.object({
    id: z.string().describe("The chosen option's id."),
    label: z.string().describe("The chosen option's label."),
  }),
})

// The input and output the chat renders for ask_player.
export type AskPlayerUITool = InferUITool<typeof askPlayer>

// The tools for one game: ask_player, plus file tools confined to GAME_DIR
// in its sandbox. Built per
// turn; the sandbox is looked up on the first call and reused for the rest of
// the turn. A failed lookup isn't kept, so the next call tries again.
export function createGameTools(gameId: string) {
  let sandboxPromise: Promise<Sandbox> | undefined
  const getSandbox = () => {
    sandboxPromise ??= getGameSandbox(gameId).then(
      ({ sandbox }) => sandbox,
      (error) => {
        sandboxPromise = undefined
        throw error
      }
    )
    return sandboxPromise
  }

  return {
    ask_player: askPlayer,

    list_files: tool({
      description:
        "List the files in the game directory, or in a folder inside it. Folders end in /.",
      inputSchema: z.object({
        path: z
          .string()
          .default(".")
          .describe("Folder to list, relative to the game directory."),
      }),
      execute: async ({ path: input }) => {
        const dir = resolveGamePath(input)
        const sandbox = await getSandbox()
        let result
        try {
          result = await sandbox.fs.list(dir, { depth: LIST_DEPTH })
        } catch (error) {
          if (error instanceof NotFoundError) {
            throw new GameToolError(`${toGamePath(dir)} does not exist`)
          }
          throw error
        }
        const entries = result.items
          .map((item) => {
            const name = toGamePath(item.path)
            return item.isDir ? `${name}/` : `${name} (${item.size} bytes)`
          })
          .sort()
        return {
          entries,
          ...(result.nextCursor ? { truncated: true } : {}),
        }
      },
    }),

    read_file: tool({
      description:
        "Read a text file from the game directory. Read a file before you change it with replace_text.",
      inputSchema: z.object({
        path: z
          .string()
          .describe("File to read, relative to the game directory."),
      }),
      execute: async ({ path: input }) => {
        const file = resolveGameFilePath(input)
        const sandbox = await getSandbox()
        return { content: await readGameFile(sandbox, file) }
      },
    }),

    write_file: tool({
      description:
        "Create a file in the game directory, or overwrite one with new content. Missing folders are created. Use it for new files and full rewrites; use replace_text for small changes.",
      inputSchema: z.object({
        path: z
          .string()
          .describe("File to write, relative to the game directory."),
        content: z.string().describe("The complete content of the file."),
      }),
      execute: async ({ path: input, content }) => {
        const file = resolveGameFilePath(input)
        const sandbox = await getSandbox()
        // Atomic, so the preview never loads a half-written file.
        await sandbox.fs.writeText(file, content, { atomic: true })
        return { path: toGamePath(file), bytes: Buffer.byteLength(content) }
      },
    }),

    replace_text: tool({
      description:
        "Replace text in a file in the game directory. old_text must occur exactly once in the file, matching it character for character, whitespace included: include enough surrounding lines to make it unique.",
      inputSchema: z.object({
        path: z
          .string()
          .describe("File to change, relative to the game directory."),
        old_text: z.string().min(1).describe("The exact text to replace."),
        new_text: z
          .string()
          .describe("The text to put in its place; empty deletes old_text."),
      }),
      execute: async ({ path: input, old_text, new_text }) => {
        const file = resolveGameFilePath(input)
        const sandbox = await getSandbox()
        const content = await readGameFile(sandbox, file)

        const index = content.indexOf(old_text)
        if (index === -1) {
          throw new GameToolError(
            `old_text was not found in ${toGamePath(file)}. Read the file again and copy the text exactly.`
          )
        }
        if (content.indexOf(old_text, index + 1) !== -1) {
          throw new GameToolError(
            `old_text occurs more than once in ${toGamePath(file)}. Include more surrounding text to make it unique.`
          )
        }

        const updated =
          content.slice(0, index) +
          new_text +
          content.slice(index + old_text.length)
        await sandbox.fs.writeText(file, updated, { atomic: true })
        return { path: toGamePath(file) }
      },
    }),
  }
}

import { GAME_DIR, GAME_INDEX_PATH, GAME_SERVER_PORT } from "@/lib/daytona/utils"

// The environment the game runs in, from lib/daytona/utils.ts. Built from the
// same constants so the prompt can't drift from the server.
export const runtime = `# Runtime

Each game has its own Daytona sandbox, a Linux machine created for this chat.

- The game lives in \`${GAME_DIR}\`. A new sandbox holds only a placeholder \`${GAME_INDEX_PATH}\` and the \`style.css\` it links; replace them with the game.
- \`index.html\` is the entry point. A static file server (\`python3 -m http.server\`) serves \`${GAME_DIR}\` on port ${GAME_SERVER_PORT}, and the preview loads \`/\` from it. Files beside \`index.html\` (scripts, styles, assets) load by relative path.
- There is no build step and no backend: ship plain HTML, CSS and JavaScript the browser runs as is. Load libraries from a CDN with a \`<script>\` tag or ES module import if you need one.
- The preview is an iframe that allows autoplay, fullscreen and gamepads. Size the game to fill its viewport and handle resizing; start audio only after a user input.`

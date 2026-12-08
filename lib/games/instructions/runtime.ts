import { GAME_DIR, GAME_INDEX_PATH, GAME_SERVER_PORT } from "@/lib/daytona/utils"

// The environment the game runs in, from lib/daytona/utils.ts. Built from the
// same constants so the prompt can't drift from the server.
export const runtime = `# Runtime

Each game has its own Daytona sandbox, a Linux machine created for this chat.

- The game lives in \`${GAME_DIR}\`. A new sandbox holds \`${GAME_INDEX_PATH}\`, the \`style.css\` it links, a placeholder \`game.js\` (a spinning cube with a welcome message) and the \`engine/\` folder described under Engine. \`index.html\` already loads \`game.js\`: replace \`game.js\` with the game, and keep \`engine/\`. Code written to any other file never runs unless something already loaded imports it, so the preview keeps showing the cube.
- \`index.html\` is the entry point. A static file server (\`python3 -m http.server\`) serves \`${GAME_DIR}\` on port ${GAME_SERVER_PORT}, and the preview loads \`/\` from it. Files beside \`index.html\` (scripts, styles, assets) load by relative path.
- There is no build step and no backend: ship plain HTML, CSS and JavaScript the browser runs as is. three.js loads from a CDN through the import map in \`index.html\`; load any other library the same way, as an ES module from a CDN such as jsDelivr.
- The preview is an iframe that allows autoplay, fullscreen and gamepads. Size the game to fill its viewport and handle resizing; start audio only after a user input.`

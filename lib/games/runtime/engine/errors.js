// Shows uncaught errors on top of the game, so a broken game says why instead
// of showing a blank screen. Loaded as a classic script before any module, so
// it also catches failed imports and syntax errors in modules.
;(() => {
  let box = null
  const seen = new Set()

  function show(message, source) {
    const text = `${message}${source ? `\n  at ${source}` : ""}`
    if (seen.has(text)) return
    seen.add(text)
    if (!box) {
      box = document.createElement("div")
      box.id = "error-overlay"
      box.style.cssText =
        "position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;max-height:45vh;overflow:auto;" +
        "padding:12px 14px;border-radius:10px;background:rgba(127,29,29,.94);color:#fee2e2;" +
        "font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;box-shadow:0 10px 40px rgba(0,0,0,.4)"
      const close = document.createElement("button")
      close.textContent = "×"
      close.style.cssText = "float:right;margin:-4px -4px 0 8px;border:0;background:none;color:inherit;font-size:18px;cursor:pointer"
      close.onclick = () => box.remove()
      box.appendChild(close)
      ;(document.body || document.documentElement).appendChild(box)
    }
    const line = document.createElement("div")
    line.textContent = text
    box.appendChild(line)
  }

  window.addEventListener(
    "error",
    (e) => {
      // Resource load failures (img/script/link) arrive as events on elements.
      if (e.target && e.target !== window && (e.target.src || e.target.href)) {
        show(`Failed to load ${e.target.src || e.target.href}`)
        return
      }
      const where = e.filename ? `${e.filename.split("/").pop()}:${e.lineno}:${e.colno}` : ""
      show(e.error?.stack?.split("\n").slice(0, 3).join("\n") || e.message, e.error?.stack ? "" : where)
    },
    true,
  )
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason
    show(`Unhandled promise rejection: ${r?.stack?.split("\n").slice(0, 3).join("\n") || r}`)
  })
})()

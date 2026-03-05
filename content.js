// Nuts.gg Hi-Lo Auto - Content script
// Hotkeys: Q = higher/same, W = lower/same, R = cashout, Space = new game, E = skip card

;(function () {
  const KEY_START = "Space"
  const KEY_HI = "KeyQ"
  const KEY_LO = "KeyW"
  const KEY_CASHOUT = "KeyR"
  const KEY_SKIP = "KeyE"

  let automationEnabled = false
  let checkInterval = null
  let lastChoiceTime = 0
  let lastStartRoundTime = 0
  let lastCashoutAttemptTime = 0
  let lastCashoutActionTime = 0
  const MIN_CHOICE_INTERVAL_MS = 200
  const MIN_START_ROUND_INTERVAL_MS = 300
  const CASHOUT_COOLDOWN_MS = 300
  const CASHOUT_ACTION_COOLDOWN_MS = 1500

  // --- Balance: find by title containing SOL (no class) ---
  function getBalanceFromPage() {
    try {
      const el = document.querySelector('[title*="SOL"]')
      if (el && el.title) {
        const m = el.title.match(/([\d.]+)\s*SOL/)
        if (m) return { sol: m[1], raw: el.title }
      }
      const all = document.querySelectorAll("[title]")
      for (const el of all) {
        const t = (el.title || "").trim()
        const m = t.match(/([\d.]+)\s*SOL/)
        if (m) return { sol: m[1], raw: t }
      }
    } catch (e) {
      console.warn("[Hi-Lo Auto] Balance read error:", e)
    }
    return null
  }

  // --- Current multiplier: find elements with text "x1.23", exclude ones inside choice buttons (HIGHER/LOWER/SAME), use last = current round ---
  function getCurrentMultiplier() {
    try {
      const isInChoiceButton = (el) => {
        const btn = el.closest && el.closest("button")
        if (!btn) return false
        const t = (btn.textContent || "").toUpperCase()
        return t.includes("HIGHER") || t.includes("LOWER") || t.includes("SAME")
      }
      let lastMult = null
      const walk = (root) => {
        root.querySelectorAll("div, span").forEach((el) => {
          if (isInChoiceButton(el)) return
          const t = (el.textContent || "").trim()
          const m = t.match(/^x([\d.]+)$/i)
          if (m && m[1]) {
            const n = parseFloat(m[1])
            if (!isNaN(n) && n >= 0 && n < 10000) lastMult = n
          }
        })
      }
      walk(document.body)
      return lastMult
    } catch (e) {
      console.warn("[Hi-Lo Auto] Multiplier read error:", e)
    }
    return null
  }

  // --- Cashout block: find by label "CASH OUT" / "CASHOUT" (for reading multiplier/value) ---
  function getCashoutBlock() {
    const candidates = document.querySelectorAll('button, [role="button"], div')
    for (const el of candidates) {
      const t = (el.textContent || "").toUpperCase()
      if (t.includes("CASH OUT") || t.includes("CASHOUT")) return el
    }
    return null
  }

  // --- Current multiplier: last child multi value in the card row at the bottom (e.g. pill "x6.30" on last card) ---
  function getCurrentCashoutMultiplier() {
    try {
      const startEl = Array.from(document.querySelectorAll("button, [role=button], div, span")).find(
        (el) => (el.textContent || "").trim().toUpperCase() === "START"
      )
      if (!startEl) return null
      let cardRow = startEl.parentElement
      while (cardRow && cardRow.parentElement) {
        if (cardRow.children.length > 1) break
        cardRow = cardRow.parentElement
      }
      if (!cardRow || cardRow.children.length < 2 || !cardRow.lastElementChild) return null
      const lastCard = cardRow.lastElementChild
      const text = (lastCard.textContent || "").replace(/\s+/g, " ")
      const m = text.match(/x([\d.]+)/i)
      if (m && m[1]) {
        const n = parseFloat(m[1])
        if (!isNaN(n) && n >= 0 && n < 10000) return n
      }
    } catch (e) {
      console.warn("[Hi-Lo Auto] Cashout multiplier read error:", e)
    }
    return null
  }

  function getCurrentCashoutValue() {
    try {
      const block = getCashoutBlock()
      if (!block) return null
      const titleEl = block.querySelector('[title*="SOL"], [title*="$"]')
      if (titleEl && titleEl.title) {
        const title = titleEl.title
        const solM = title.match(/\(?([\d.]+)\s*SOL\)?/)
        const usdM = title.match(/\$\s*([\d.]+)/)
        const sol = solM ? parseFloat(solM[1]) : null
        const usd = usdM ? parseFloat(usdM[1]) : null
        if (sol != null || usd != null) return { sol, usd, raw: title }
      }
      const text = (block.textContent || "").replace(/[$,]/g, "")
      const usdM = text.match(/([\d.]+)/)
      if (usdM) return { usd: parseFloat(usdM[1]), raw: usdM[1] }
    } catch (e) {
      console.warn("[Hi-Lo Auto] Cashout value read error:", e)
    }
    return null
  }

  // --- Current card rank: find element with text exactly A / K / ACE / KING, not in a button ---
  function getCurrentCardRank() {
    try {
      const all = document.querySelectorAll("div, span")
      for (const el of all) {
        if (el.closest("button")) continue
        const raw = (el.textContent || "").trim()
        if (raw === "A" || raw === "K") return raw
        if (raw.toUpperCase() === "ACE") return "A"
        if (raw.toUpperCase() === "KING") return "K"
      }
    } catch (e) {
      console.warn("[Hi-Lo Auto] Card rank error:", e)
    }
    return null
  }

  // --- Choice buttons: find by label HIGHER / LOWER / SAME and multiplier "x1.23" (no class selectors) ---
  function getChoiceButtons() {
    const results = []
    const seenButtons = new Set()
    try {
      const buttons = document.querySelectorAll("button:not([disabled])")
      for (const btn of buttons) {
        const text = (btn.textContent || "").toUpperCase()
        if (
          text.includes("START") ||
          text.includes("PLAY") ||
          text.includes("CASH OUT")
        )
          continue
        const multMatch = text.match(/X([\d.]+)/)
        if (!multMatch) continue
        const mult = parseFloat(multMatch[1])
        if (isNaN(mult) || mult <= 0) continue
        let label = "CARD"
        if (text.includes("LOWER")) label = "LOWER"
        else if (text.includes("HIGHER")) label = "HIGHER"
        else if (text.includes("SAME")) label = "SAME"
        if (seenButtons.has(btn)) continue
        seenButtons.add(btn)
        results.push({ label, mult, button: btn })
      }
      if (results.length === 0) return []
      const cardChoices = results.filter((c) => c.label === "CARD")
      const mainChoices = results.filter((c) => c.label !== "CARD")
      const byLabel = {}
      for (const c of mainChoices) {
        if (!byLabel[c.label] || c.mult < byLabel[c.label].mult)
          byLabel[c.label] = c
      }
      return [...Object.values(byLabel), ...cardChoices]
    } catch (e) {
      console.warn("[Hi-Lo Auto] Choice buttons error:", e)
    }
    return []
  }

  // --- Pick best choice using hotkeys only. Ace/King = choose SAME: Ace → W, King → Q ---
  function doBestChoice() {
    const cardRank = getCurrentCardRank()
    if (cardRank === "A") {
      dispatchKeyFull(KEY_LO) // Ace → W = SAME (lower/same)
      return
    }
    if (cardRank === "K") {
      dispatchKeyFull(KEY_HI) // King → Q = SAME (higher/same)
      return
    }
    const choices = getChoiceButtons()
    if (choices.length === 0) return
    const hasHigher = choices.some((c) => c.label === "HIGHER")
    const hasLower = choices.some((c) => c.label === "LOWER")
    if (hasHigher && !hasLower) {
      dispatchKeyFull(KEY_LO) // Only HIGHER + SAME visible = Ace → W = SAME
      return
    }
    if (hasLower && !hasHigher) {
      dispatchKeyFull(KEY_HI) // Only LOWER + SAME visible = King → Q = SAME
      return
    }
    const bestMult = Math.max(...choices.map((c) => c.mult))
    const best = choices.find((c) => c.mult === bestMult)
    if (!best) return
    const code =
      best.label === "HIGHER" ? KEY_HI : best.label === "LOWER" ? KEY_LO : null
    if (code) dispatchKeyFull(code)
  }

  function dispatchKey(code) {
    const key = code === "Space" ? " " : code.replace("Key", "").toLowerCase()
    const ev = new KeyboardEvent("keydown", { code, key, bubbles: true })
    document.body.dispatchEvent(ev)
  }

  // Full keydown + keyup on body, document, and window so game hotkeys see it
  function dispatchKeyFull(code) {
    const key = code === "Space" ? " " : code.replace("Key", "").toLowerCase()
    const keyCode =
      code === "Space"
        ? 32
        : code === "KeyQ"
          ? 81
          : code === "KeyW"
            ? 87
            : code === "KeyR"
              ? 82
              : code === "KeyE"
                ? 69
                : 0
    const opts = { code, key, keyCode, bubbles: true }
    for (const target of [document.body, document, window]) {
      if (!target) continue
      target.dispatchEvent(new KeyboardEvent("keydown", opts))
      target.dispatchEvent(new KeyboardEvent("keyup", { ...opts }))
    }
  }

  // --- Start new round: hotkey Space ---
  function startNewRound() {
    const now = Date.now()
    if (now - lastStartRoundTime < MIN_START_ROUND_INTERVAL_MS) return
    lastStartRoundTime = now
    dispatchKeyFull(KEY_START)
  }

  // --- Cash out: hotkey R ---
  function doCashout() {
    dispatchKeyFull(KEY_CASHOUT)
  }

  // --- Check thresholds and automation loop ---
  async function tick() {
    if (!automationEnabled) return
    const now = Date.now()

    let settings = {}
    try {
      settings = await chrome.storage.local.get([
        "cashoutMultiplier",
        "cashoutValue",
        "cashoutValueIsSol",
        "automationEnabled",
        "choiceDelayMs",
      ])
    } catch (e) {
      if (e && e.message && e.message.includes("invalidated")) {
        stopAutomation()
      }
      return
    }
    if (settings.automationEnabled === false) {
      automationEnabled = false
      return
    }

    const userDelay = parseInt(settings.choiceDelayMs, 10) || 0
    const delayMs = userDelay > 0 ? userDelay : MIN_CHOICE_INTERVAL_MS
    const minDelayMs = Math.min(MIN_CHOICE_INTERVAL_MS, delayMs)
    if (now - lastChoiceTime < minDelayMs) return

    // Current round multiplier: prefer cashout block; else min of choice buttons (current mult, not "if you pick higher"); else DOM walk
    const cashoutMult = getCurrentCashoutMultiplier()
    const choiceButtons = getChoiceButtons()
    const choiceMult =
      choiceButtons.length > 0
        ? Math.min(...choiceButtons.map((c) => c.mult))
        : null
    const mult =
      cashoutMult != null && cashoutMult > 0
        ? cashoutMult
        : choiceMult != null
          ? choiceMult
          : getCurrentMultiplier()
    const cashoutVal = getCurrentCashoutValue()

    // After we just cashed out: don't spam R; only start new round (Space) when UI shows no choices
    if (now - lastCashoutActionTime < CASHOUT_ACTION_COOLDOWN_MS) {
      if (choiceButtons.length === 0) {
        startNewRound()
        lastChoiceTime = now
      }
      return
    }

    // Cash out by multiplier threshold — fire once, then cooldown so we can start new round
    const multThreshold = parseFloat(settings.cashoutMultiplier)
    if (
      !isNaN(multThreshold) &&
      multThreshold > 0 &&
      mult != null &&
      mult >= multThreshold
    ) {
      doCashout()
      lastChoiceTime = now
      lastCashoutAttemptTime = now
      lastCashoutActionTime = now
      return
    }

    // Cash out by value threshold — fire once, then cooldown so we can start new round
    const valThreshold = parseFloat(settings.cashoutValue)
    if (!isNaN(valThreshold) && valThreshold > 0 && cashoutVal) {
      const currentVal = settings.cashoutValueIsSol
        ? cashoutVal.sol
        : cashoutVal.usd
      if (currentVal != null && currentVal >= valThreshold) {
        doCashout()
        lastChoiceTime = now
        lastCashoutAttemptTime = now
        lastCashoutActionTime = now
        return
      }
    }

    // If round is lost (current mult is 0), don't make another choice — start new round
    if (mult === 0) {
      startNewRound()
      lastChoiceTime = now
      return
    }

    // If we have Hi/Lo choices, pick the best one (use full delay)
    const choices = getChoiceButtons()
    if (choices.length > 0) {
      if (
        now - lastChoiceTime >= delayMs &&
        now - lastCashoutAttemptTime >= CASHOUT_COOLDOWN_MS
      ) {
        // Re-check cashout right before choosing: we might have read a stale mult earlier in this tick
        const cashoutMult2 = getCurrentCashoutMultiplier()
        const choiceMult2 =
          choices.length > 0 ? Math.min(...choices.map((c) => c.mult)) : null
        const mult2 =
          cashoutMult2 != null && cashoutMult2 > 0
            ? cashoutMult2
            : choiceMult2 != null
              ? choiceMult2
              : getCurrentMultiplier()
        const cashoutVal2 = getCurrentCashoutValue()
        if (
          !isNaN(multThreshold) &&
          multThreshold > 0 &&
          mult2 != null &&
          mult2 >= multThreshold
        ) {
          doCashout()
          lastChoiceTime = now
          lastCashoutAttemptTime = now
          lastCashoutActionTime = now
          return
        }
        if (!isNaN(valThreshold) && valThreshold > 0 && cashoutVal2) {
          const currentVal2 = settings.cashoutValueIsSol
            ? cashoutVal2.sol
            : cashoutVal2.usd
          if (currentVal2 != null && currentVal2 >= valThreshold) {
            doCashout()
            lastChoiceTime = now
            lastCashoutAttemptTime = now
            lastCashoutActionTime = now
            return
          }
        }
        doBestChoice()
        lastChoiceTime = now
      }
      return
    }

    // No choices = round ended or not started. Start new round so auto resumes after cashout/loss.
    startNewRound()
    lastChoiceTime = now
  }

  function startAutomation() {
    if (checkInterval) return
    automationEnabled = true
    checkInterval = setInterval(tick, 200)
  }

  function stopAutomation() {
    automationEnabled = false
    if (checkInterval) {
      clearInterval(checkInterval)
      checkInterval = null
    }
  }

  // --- Messaging: popup asks for balance / start / stop / settings ---
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    try {
      if (msg.type === "GET_BALANCE") {
        sendResponse({ balance: getBalanceFromPage() })
      } else if (msg.type === "START_AUTOMATION") {
        startAutomation()
        sendResponse({ ok: true })
      } else if (msg.type === "STOP_AUTOMATION") {
        stopAutomation()
        sendResponse({ ok: true })
      } else if (msg.type === "GET_STATE") {
        sendResponse({
          automationEnabled,
          multiplier: getCurrentMultiplier(),
          cashoutValue: getCurrentCashoutValue(),
          balance: getBalanceFromPage(),
        })
      } else {
        sendResponse({})
      }
    } catch (e) {
      if (e && e.message && e.message.includes("invalidated"))
        sendResponse({
          error: "Extension was reloaded; please refresh this page.",
        })
      else sendResponse({})
    }
    return true
  })

  // --- Restore automation state from storage (e.g. after reload) ---
  try {
    chrome.storage.local.get(["automationEnabled"], (data) => {
      try {
        if (data && data.automationEnabled) startAutomation()
      } catch (_) {}
    })
  } catch (_) {}
})()

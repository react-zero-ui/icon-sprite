"use client"

import { SharpDarkMode, SharpLightMode } from "@react-zero-ui/icon-sprite"
import { useState } from "react"

export default function ClientIcons() {
  const [dark, setDark] = useState(false)
  const ModeIcon = dark ? SharpDarkMode : SharpLightMode
  return (
    <main>
      <button data-testid="toggle-sharp" onClick={() => setDark((value) => !value)} type="button">
        <ModeIcon
          aria-hidden={false}
          aria-label={dark ? "Dark mode" : "Light mode"}
          color={dark ? "rgb(0, 128, 255)" : "rgb(255, 128, 0)"}
          data-testid="client-sharp"
          role="img"
          size={dark ? 48 : 32}
        />
        Toggle mode
      </button>
    </main>
  )
}

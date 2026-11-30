/**
 * Whether a subagent's session ended in an error (fork incident H59): after a network change the books subagent
 * stopped with "unknown certificate verification error" and the error text was presented as completed work.
 */
import type { PluginInput } from "@opencode-ai/plugin"

import { normalizeSDKResponse } from "../../shared"

type ErrorLike = { name?: unknown; message?: unknown; data?: { message?: unknown } }
type MessageLike = { info?: { role?: string; error?: ErrorLike } }

function errorText(error: ErrorLike): string {
  const message = typeof error.data?.message === "string" ? error.data.message : typeof error.message === "string" ? error.message : ""
  const name = typeof error.name === "string" ? error.name : "Error"
  return message ? `${name}: ${message}` : name
}

/** The error of the subagent's last assistant message, or undefined when it finished normally (or cannot be read). */
export async function subagentFailure(client: PluginInput["client"], sessionId: string | undefined, directory?: string): Promise<string | undefined> {
  if (!sessionId) return undefined
  try {
    const response = await client.session.messages({ path: { id: sessionId }, ...(directory ? { query: { directory } } : {}) })
    const messages = normalizeSDKResponse(response, [] as MessageLike[])
    const last = [...messages].reverse().find((message) => message.info?.role === "assistant")
    return last?.info?.error ? errorText(last.info.error) : undefined
  } catch {
    return undefined
  }
}

/// <reference types="bun-types" />

import { afterAll, afterEach, beforeEach, describe, expect, it, mock } from "bun:test"
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { PluginInput } from "@opencode-ai/plugin"
import { writeBoulderState } from "../../features/boulder-state"
import type { SessionState } from "./types"
import { buildAdvanceDirective, buildVerificationReturnedDirective } from "./verification-reminders"
import { unsafeTestValue } from "../../../../../test-support/unsafe-test-value"

const isCallerOrchestratorMock = mock(async () => true)
afterAll(() => { mock.restore() })

const { createToolExecuteAfterHandler } = await import("./tool-execute-after")

const PARENT = "ses_parent"
const CHILD = "ses_child_books"
// The exact end of the subagent in the books session (fork incident H59, 29-11-2026).
const NETWORK_ERROR = { name: "UnknownError", data: { message: "unknown certificate verification error" } }

describe("Atlas completion after a subagent returns (fork incident H59)", () => {
  let directory = ""
  let planPath = ""

  beforeEach(() => {
    directory = join(tmpdir(), `atlas-h59-${crypto.randomUUID()}`)
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true })
    planPath = join(directory, "plan.md")
    writeFileSync(planPath, "# Plan\n\n## TODOs\n- [x] 1. Freeze the inventory\n- [ ] 2. Choose keepers and list deletions\n")
    writeBoulderState(directory, {
      active_plan: planPath,
      started_at: "2026-11-29T21:47:23Z",
      session_ids: [PARENT],
      session_origins: { [PARENT]: "direct" },
      plan_name: "books",
      task_sessions: {
        "todo:2": { task_key: "todo:2", task_label: "2", task_title: "Choose keepers and list deletions", session_id: `opencode:${CHILD}`, agent: "sisyphus-junior", category: "quick", updated_at: "2026-11-29T22:10:35Z" },
      },
    })
  })

  afterEach(() => {
    if (directory && existsSync(directory)) rmSync(directory, { recursive: true, force: true })
  })

  function handlerFor(childLastMessage: Record<string, unknown>, state: SessionState) {
    const client = unsafeTestValue<PluginInput["client"]>({
      session: {
        get: async (input: { path: { id: string } }) => ({ data: { parentID: input.path.id === CHILD ? PARENT : undefined } }),
        messages: async () => ({ data: [{ info: { role: "user" }, parts: [] }, { info: { role: "assistant", ...childLastMessage }, parts: [] }] }),
      },
    })
    return createToolExecuteAfterHandler({
      ctx: { client, project: { id: "p", worktree: directory, time: { created: 1 } }, directory, worktree: directory, serverUrl: new URL("https://example.com"), experimental_workspace: { register: () => undefined }, $: Bun.$ } satisfies PluginInput,
      pendingFilePaths: new Map(),
      pendingTaskRefs: new Map(),
      autoCommit: true,
      getState: () => state,
      isCallerOrchestrator: isCallerOrchestratorMock,
      collectGitDiffStats: (() => []) as never,
      formatFileChanges: (() => "No file changes detected.") as never,
    })
  }

  it("#given the subagent ended in an error #then it is reported as failed, not completed, and the task is not marked verified", async () => {
    // given
    const state: SessionState = { promptFailureCount: 0 }
    const output = { title: "task", output: `unknown certificate verification error\n\nto continue: task(task_id="${CHILD}", prompt="...")`, metadata: { sessionId: CHILD } }

    // when
    await handlerFor({ error: NETWORK_ERROR }, state)({ tool: "task", sessionID: PARENT, callID: "c1" }, output)

    // then
    expect(output.output).not.toContain("SUBAGENT WORK COMPLETED")
    expect(output.output).not.toContain(buildAdvanceDirective("books"))
    expect(output.output).toContain("unknown certificate verification error")
    expect(state.verifiedTaskKeys?.has("todo:2") ?? false).toBe(false)
  })

  it("#given a verification result for a task the lead has not marked #then it is not told the task is already marked complete", async () => {
    // given
    const state: SessionState = { promptFailureCount: 0, verifiedTaskKeys: new Set(["todo:2"]) }
    const output = { title: "task", output: "VERDICT: confirmed - 42 keepers, 50 deletions match.", metadata: { sessionId: CHILD } }

    // when
    await handlerFor({ finish: "stop", time: { created: 1, completed: 2 } }, state)({ tool: "task", sessionID: PARENT, callID: "c2" }, output)

    // then
    expect(output.output).not.toContain(buildAdvanceDirective("books"))
    expect(output.output).toContain(buildVerificationReturnedDirective("books", "2"))
  })
})

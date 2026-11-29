# dshgo-session-admin

English | [简体中文](#简体中文)

List and permanently delete DSH sessions on the local engine — the same effect as
long-pressing a conversation in the app and choosing "永久删除".

## Host & platform

This plugin needs a dsh-Go engine that exposes the `sessionPersistence.dshGoDeletion`
seam (engine patch `dshGoDeletionVersion = 2`, shipped in dsh-Go 1.4.x). It works on
the dsh-Go native engine on **Android / iOS / HarmonyOS**. It does **not** work on
desktop `dsh web`, which has no such seam and throws
"当前引擎没有暴露会话删除接口（sessionPersistence.dshGoDeletion），请升级 dsh-Go".

Two tools:

- `session_list` — returns `{ total, returned, sessions: [{ sessionId, title, createdAt, cwd }] }`.
  Use it to reconcile what is actually in the store before/after a batch import.
- `session_delete` — accepts `sessionId` or `sessionIds` (batch) and returns
  `{ deleted, deletedIds, failed: [{ sessionId, reason }] }`. It deletes only the
  session log and its subagent tree; workspace files are untouched. Unknown ids are
  reported in `failed` (never silently ignored), and a session that still has a live
  agent is rejected with a reason.

Deletion runs through the engine's own lifecycle seam
(`sessionPersistence.dshGoDeletion.delete`), so tombstones, subagent cascade and
artifact cleanup behave exactly like the app's delete action.

## Install

Install from the dsh-Go plugin manager with the registry spec
`dshgo-session-admin@latest` (or a pinned version).

Local `.tgz` packages are rejected on HarmonyOS with `OHOS_PLUGIN_UNSUPPORTED`.

## License

MIT

---

## 简体中文

在**本机引擎**里列出会话、永久删除会话——效果等同 App 里长按会话 ›「永久删除」。

## 适用平台

本插件要求 dsh-Go 引擎暴露 `sessionPersistence.dshGoDeletion` 接口（引擎补丁
`dshGoDeletionVersion = 2`，dsh-Go 1.4.x 起自带）。**安卓 / iOS / 鸿蒙**的 dsh-Go 本机引擎都能用；
桌面 `dsh web` 没有这个接口，加载会报「当前引擎没有暴露会话删除接口（sessionPersistence.dshGoDeletion），请升级 dsh-Go」。

两个工具：

- `session_list`：返回 `{ total, returned, sessions: [{ sessionId, title, createdAt, cwd }] }`，
  用于批量重导前后核对「库里到底还有哪些会话」。
- `session_delete`：接受 `sessionId` 或批量 `sessionIds`，返回
  `{ deleted, deletedIds, failed: [{ sessionId, reason }] }`。**只删会话记录与其子代理会话树，
  不动工作区文件**；删除不存在的 id 会出现在 `failed` 并给出原因（不会静默成功）；
  仍有活跃 agent 的会话会被拒绝并说明原因。

删除走引擎自己的生命周期接口 `sessionPersistence.dshGoDeletion.delete`，
墓碑、子会话级联、产物清理与 App 内删除行为一致。

### 安装

在 **dsh-Go 插件管理器**里用 registry spec 安装：`dshgo-session-admin@latest`（或钉住某个版本）。
鸿蒙本机不接受本地 `.tgz` 包（会报 `OHOS_PLUGIN_UNSUPPORTED`）。

### 许可

MIT

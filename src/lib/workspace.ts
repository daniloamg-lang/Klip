import type { Workspace } from './types'

export function isFolderInTrash(workspace: Workspace, folderId: string | null): boolean {
  const visited = new Set<string>()
  let currentId = folderId
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId)
    const folder = workspace.folders.find((candidate) => candidate.id === currentId)
    if (!folder) return false
    if (folder.trashedAt) return true
    currentId = folder.parentId
  }
  return false
}

export function activeNotes(workspace: Workspace) {
  return workspace.notes.filter(
    (note) => !note.trashedAt && !isFolderInTrash(workspace, note.folderId),
  )
}

export function activeFolders(workspace: Workspace) {
  return workspace.folders.filter((folder) => !isFolderInTrash(workspace, folder.id))
}

export function sortedFolders(workspace: Workspace) {
  return activeFolders(workspace).sort((a, b) => a.name.localeCompare(b.name))
}

export function sortedNotes(workspace: Workspace, folderId?: string | null) {
  return activeNotes(workspace)
    .filter((note) => folderId === undefined || note.folderId === folderId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function uniqueTitle(baseTitle: string, titles: string[]): string {
  const existing = new Set(titles.map((title) => title.trim().toLocaleLowerCase()))
  if (!existing.has(baseTitle.trim().toLocaleLowerCase())) return baseTitle
  let number = 2
  while (existing.has(`${baseTitle} ${number}`.toLocaleLowerCase())) number += 1
  return `${baseTitle} ${number}`
}

export function moveNoteToFolder(
  workspace: Workspace,
  noteId: string,
  folderId: string | null,
  updatedAt = new Date().toISOString(),
): Workspace {
  const note = workspace.notes.find((candidate) => candidate.id === noteId)
  if (!note || note.trashedAt || note.folderId === folderId) return workspace
  if (folderId && (
    !workspace.folders.some((folder) => folder.id === folderId) ||
    isFolderInTrash(workspace, folderId)
  )) return workspace

  return {
    ...workspace,
    notes: workspace.notes.map((candidate) =>
      candidate.id === noteId
        ? { ...candidate, folderId, updatedAt }
        : candidate),
  }
}

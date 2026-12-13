import { describe, expect, it } from 'vitest'
import { activeFolders, activeNotes, isFolderInTrash, moveNoteToFolder } from './workspace'
import type { Folder, Note, Workspace } from './types'

function note(id: string, folderId: string | null, trashedAt?: string): Note {
  return {
    id,
    title: id,
    content: '',
    folderId,
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...(trashedAt ? { trashedAt } : {}),
  }
}

function folder(id: string, parentId: string | null, trashedAt?: string): Folder {
  return {
    id,
    name: id,
    parentId,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...(trashedAt ? { trashedAt } : {}),
  }
}

function workspace(folders: Folder[], notes: Note[]): Workspace {
  return { formatVersion: 1, folders, notes }
}

describe('workspace trash filtering', () => {
  it('hides descendants of a trashed folder without deleting them', () => {
    const data = workspace(
      [folder('parent', null, '2026-01-02'), folder('child', 'parent')],
      [note('inside', 'child')],
    )

    expect(isFolderInTrash(data, 'child')).toBe(true)
    expect(activeFolders(data)).toEqual([])
    expect(activeNotes(data)).toEqual([])
    expect(data.folders).toHaveLength(2)
    expect(data.notes).toHaveLength(1)
  })

  it('keeps independently trashed notes out of active results', () => {
    const data = workspace(
      [folder('active', null)],
      [note('live', 'active'), note('trash', 'active', '2026-01-02')],
    )

    expect(activeNotes(data).map((item) => item.id)).toEqual(['live'])
  })
})

describe('moveNoteToFolder', () => {
  it('moves an active note into a folder and back to the library root', () => {
    const data = workspace(
      [folder('songs', null)],
      [note('chorus', null)],
    )

    const moved = moveNoteToFolder(data, 'chorus', 'songs', '2026-01-03')
    const unfiled = moveNoteToFolder(moved, 'chorus', null, '2026-01-04')

    expect(moved.notes[0].folderId).toBe('songs')
    expect(moved.notes[0].updatedAt).toBe('2026-01-03')
    expect(unfiled.notes[0].folderId).toBeNull()
    expect(unfiled.notes[0].updatedAt).toBe('2026-01-04')
  })

  it('rejects trashed, missing, and unchanged destinations', () => {
    const data = workspace(
      [folder('trash', null, '2026-01-02')],
      [note('active', null), note('trashed', null, '2026-01-02')],
    )

    expect(moveNoteToFolder(data, 'active', 'trash')).toBe(data)
    expect(moveNoteToFolder(data, 'active', 'missing')).toBe(data)
    expect(moveNoteToFolder(data, 'trashed', null)).toBe(data)
    expect(moveNoteToFolder(data, 'active', null)).toBe(data)
  })
})

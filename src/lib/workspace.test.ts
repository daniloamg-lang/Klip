import { describe, expect, it } from 'vitest'
import { activeFolders, activeNotes, isFolderInTrash } from './workspace'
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

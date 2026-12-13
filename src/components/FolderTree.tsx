import { ChevronRight, Folder, FolderPlus, MoreHorizontal } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import type { Folder as FolderType, Workspace } from '../lib/types'
import { activeFolders, activeNotes } from '../lib/workspace'

interface FolderTreeProps {
  workspace: Workspace
  selectedFolderId: string | null | undefined
  expandedIds: Set<string>
  onSelect: (id: string | null | undefined) => void
  onToggle: (id: string) => void
  onAddChild: (parentId: string | null) => void
  onDelete: (folder: FolderType) => void
  onMoveNote: (noteId: string, folderId: string | null) => void
  draggingNoteId: string | null
}

export function FolderTree({
  workspace,
  selectedFolderId,
  expandedIds,
  onSelect,
  onToggle,
  onAddChild,
  onDelete,
  onMoveNote,
  draggingNoteId,
}: FolderTreeProps) {
  const folders = activeFolders(workspace)
  const notes = activeNotes(workspace)
  const [dropTargetId, setDropTargetId] = useState<string | null | undefined>(undefined)

  function allowDrop(event: DragEvent, folderId: string | null) {
    if (!draggingNoteId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropTargetId(folderId)
  }

  function finishDrop(event: DragEvent, folderId: string | null) {
    event.preventDefault()
    if (!draggingNoteId) return
    const noteId = event.dataTransfer.getData('application/x-klip-note-id') || draggingNoteId
    setDropTargetId(undefined)
    if (noteId) onMoveNote(noteId, folderId)
  }

  function renderFolder(folder: FolderType, depth = 0) {
    const children = folders
      .filter((candidate) => candidate.parentId === folder.id)
      .sort((a, b) => a.name.localeCompare(b.name))
    const count = notes.filter((note) => note.folderId === folder.id).length
    const expanded = expandedIds.has(folder.id)

    return (
      <div key={folder.id}>
        <div
          className={`folder-row ${selectedFolderId === folder.id ? 'selected' : ''} ${draggingNoteId ? 'drop-enabled' : ''} ${draggingNoteId && dropTargetId === folder.id ? 'drop-target' : ''}`}
          style={{ paddingInlineStart: `${10 + depth * 14}px` }}
          onDragEnter={(event) => allowDrop(event, folder.id)}
          onDragOver={(event) => allowDrop(event, folder.id)}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTargetId(undefined)
          }}
          onDrop={(event) => finishDrop(event, folder.id)}
        >
          <button className="tree-disclosure" onClick={() => onToggle(folder.id)} aria-label={expanded ? 'Collapse folder' : 'Expand folder'}>
            <ChevronRight size={13} className={expanded ? 'expanded' : ''} />
          </button>
          <button className="folder-select" onClick={() => onSelect(folder.id)}>
            <Folder size={15} fill="currentColor" />
            <span>{folder.name}</span>
            <small>{count || ''}</small>
          </button>
          <button className="tree-action" onClick={() => onAddChild(folder.id)} aria-label={`Add subfolder to ${folder.name}`}>
            <FolderPlus size={13} />
          </button>
          <button className="tree-action" onClick={() => onDelete(folder)} aria-label={`Delete ${folder.name}`}>
            <MoreHorizontal size={14} />
          </button>
        </div>
        {expanded && children.map((child) => renderFolder(child, depth + 1))}
      </div>
    )
  }

  const roots = folders
    .filter((folder) => folder.parentId === null)
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="folder-tree">
      <button
        className={`folder-row top-level ${selectedFolderId === undefined ? 'selected' : ''} ${draggingNoteId ? 'drop-enabled' : ''} ${draggingNoteId && dropTargetId === null ? 'drop-target' : ''}`}
        onClick={() => onSelect(undefined)}
        onDragEnter={(event) => allowDrop(event, null)}
        onDragOver={(event) => allowDrop(event, null)}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTargetId(undefined)
        }}
        onDrop={(event) => finishDrop(event, null)}
      >
        <span className="all-notes-icon" />
        All notes
        <small>{notes.length}</small>
      </button>
      {roots.map((folder) => renderFolder(folder))}
      <button
        className="add-folder-row"
        onClick={() => onAddChild(null)}
      >
        <FolderPlus size={14} />
        New folder
      </button>
    </div>
  )
}

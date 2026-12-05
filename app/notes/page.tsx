"use client";

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { NotesData, Note, TextBlock, NoteType, CopyMode, Tab, Group } from '@/lib/notes/types';
import { fetchNotesData, persistNotesData, createDefaultData, readNotesCache, clearNotesCache } from '@/lib/notes/storage';
import { GroupSelector } from '@/components/notes/group-selector';
import { TabBar } from '@/components/notes/tab-bar';
import { AddNoteModal } from '@/components/notes/add-note-modal';
import { NotesList } from '@/components/notes/notes-list';
import { NoteEditModal } from '@/components/notes/note-edit-modal';
import { BlockEditModal } from '@/components/notes/block-edit-modal';
import { NoteFocusModal } from '@/components/notes/note-focus-modal';
import { ConfirmDialog } from '@/components/notes/confirm-dialog';
import { useFocusHotkey } from '@/lib/use-focus-hotkey';
import { ContextMenu } from '@/components/notes/context-menu';
import { Loading } from '@/components/ui/loading';
import { NotesPageSkeleton } from '@/components/notes/notes-page-skeleton';
import { useRefresh } from '@/components/providers/refresh-provider';
import { useNotes } from '@/components/providers/notes-provider';
import { EnvironmentProvider } from '@/components/providers/environment-provider';
import { EnvironmentBar } from '@/components/notes/environment-bar';
import { Environment, substituteVariables } from '@/lib/notes/env';
import { copyToClipboard } from '@/lib/notes/clipboard';
import { getEnvCopyTarget, setEnvCopyTarget } from '@/lib/notes/env-copy';
import { EncryptionNotice } from '@/components/notes/encryption-notice';
import { RefreshCw, ArrowUpDown, ArrowUp, ArrowDown, Search, Grid3x3, List, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useMemo } from 'react';
import { toast } from 'sonner';

export default function NotesPage() {
  const router = useRouter();
  const { status } = useSession();
  const { registerRefresh, unregisterRefresh } = useRefresh();

  // All hooks must be called before any conditional returns
  const { notesData: data, setNotesData: setData } = useNotes();
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [editingBlock, setEditingBlock] = useState<{ note: Note; block: TextBlock } | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [deletingBlock, setDeletingBlock] = useState<{ noteId: string; blockId: string } | null>(null);
  const [tabDeleteWarning, setTabDeleteWarning] = useState(false);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sortMode, setSortMode] = useState<'custom' | 'latest' | 'oldest'>('custom');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showAddNoteModal, setShowAddNoteModal] = useState(false);
  // Block that gets auto-copied to the clipboard when the environment changes (per tab)
  const [envCopyBlockId, setEnvCopyBlockId] = useState<string | null>(null);
  // Note shown in the focus modal until the user closes it
  const [focusedNoteId, setFocusedNoteId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    note: Note;
    block: TextBlock;
  } | null>(null);

  // Load data function
  const loadData = async (forceFetch = false) => {
    // If not a force fetch and we already have data, skip
    if (!forceFetch && data) return;

    // Show cached data instantly, then refresh from the DB in the background
    if (!data) {
      const cached = readNotesCache();
      if (cached) setData(cached);
    }

    // Single fetch: fetchNotesData reports whether the data came from the DB
    // (it also updates the local cache on success)
    const { data: loadedData, fromDB } = await fetchNotesData();
    setData(loadedData);

    // If no existing data was found and we loaded default data, persist it
    if (!fromDB && loadedData.groups.length > 0) {
      await persistNotesData(loadedData);
    }
  };

  useFocusHotkey("P", "[data-environment-trigger]", undefined, (el) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))
  );

  // Redirect to login if not authenticated
  useEffect(() => {
    if (status === 'unauthenticated') {
      clearNotesCache();
      router.push('/signin');
    }
  }, [status, router]);

  // Load data when authenticated
  useEffect(() => {
    if (status === 'authenticated') {
      loadData(false);
    }
  }, [status, data]); // Added data to deps to allow loadData to check it properly

  // Register refresh function
  useEffect(() => {
    registerRefresh('notes', loadData);
    return () => {
      unregisterRefresh('notes');
    };
  }, [registerRefresh, unregisterRefresh]);

  // Note: We no longer auto-save all data on change
  // Individual note operations (create, update, delete) now use dedicated API endpoints
  // This useEffect is kept for backward compatibility but can be removed if not needed
  // useEffect(() => {
  //   if (data && hasAccess) {
  //     persistNotesData(data);
  //   }
  // }, [data, hasAccess]);

  // Use default data shell for consistent UI while loading
  const displayData = useMemo(() => data || createDefaultData(), [data]);
  const isLoading = !data;

  // Calculate active group and tab (before conditional returns)
  const activeGroup = displayData.groups.find((g) => g.id === displayData.activeGroupId);
  const activeTab = activeGroup?.tabs.find((t) => t.id === displayData.activeTabId);
  const focusedNote = focusedNoteId ? activeTab?.notes.find((n) => n.id === focusedNoteId) : undefined;

  // Check if note limit reached (9 notes per tab)
  const isNoteLimitReached = useMemo(() => {
    if (!activeTab) return false;
    return activeTab.notes.length >= 9;
  }, [activeTab]);

  // Keyboard shortcut for Add New (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (isNoteLimitReached) {
          toast.error('You can only create 9 notes per tab. Please delete a note before adding a new one.');
          return;
        }
        setShowAddNoteModal(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isNoteLimitReached]);

  // Load the "copy on environment change" block for the active tab
  useEffect(() => {
    if (!displayData.activeTabId) return;
    setEnvCopyBlockId(getEnvCopyTarget(displayData.activeTabId)?.blockId ?? null);
  }, [displayData.activeTabId]);

  // Sort and filter notes based on sortMode and search (must be before conditional returns)
  // Pinned notes always appear first, sorted by pin number, then unpinned notes
  const sortedNotes = useMemo(() => {
    if (!activeTab) return [];
    
    let notes = [...activeTab.notes]; // Create a copy to avoid mutating original
    
    // Apply search filter first
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      notes = notes.filter(note => 
        note.title.toLowerCase().includes(query) ||
        note.blocks.some(block => block.content.toLowerCase().includes(query))
      );
    }
    
    // Separate pinned and unpinned notes
    const pinnedNotes = notes.filter(note => note.pin != null && note.pin > 0);
    const unpinnedNotes = notes.filter(note => !note.pin || note.pin <= 0);
    
    // Sort pinned notes by pin number (ascending: pin1, pin2, pin3...)
    pinnedNotes.sort((a, b) => (a.pin ?? 0) - (b.pin ?? 0));
    
    // Sort unpinned notes based on sortMode
    if (sortMode === 'latest') {
      // Sort by updatedAt descending (newest first)
      // Fallback to createdAt if updatedAt is missing
      unpinnedNotes.sort((a, b) => {
        const aTime = a.updatedAt || a.createdAt || 0;
        const bTime = b.updatedAt || b.createdAt || 0;
        return bTime - aTime; // Descending (newest first)
      });
    } else if (sortMode === 'oldest') {
      // Sort by createdAt ascending (oldest first)
      unpinnedNotes.sort((a, b) => {
        const aTime = a.createdAt || a.updatedAt || 0;
        const bTime = b.createdAt || b.updatedAt || 0;
        return aTime - bTime; // Ascending (oldest first)
      });
    } else {
      // Custom sort: by createdAt descending (newest first as default)
      unpinnedNotes.sort((a, b) => {
        const aTime = a.createdAt || a.updatedAt || 0;
        const bTime = b.createdAt || b.updatedAt || 0;
        return bTime - aTime; // Descending (newest first)
      });
    }
    
    // Return pinned notes first, then unpinned notes
    return [...pinnedNotes, ...unpinnedNotes];
  }, [activeTab, sortMode, searchQuery]);

  // Show loading while checking auth
  if (status === 'loading') {
    return <Loading fullScreen />;
  }

  // Don't render if not authenticated
  if (status === 'unauthenticated') {
    return null;
  }

  // Removed early return for !data to allow shell to render with skeleton items

  // Group Management
  const handleGroupChange = (groupId: string) => {
    if (!data) return;
    const group = data.groups.find((g) => g.id === groupId);
    if (group) {
      const d = data;
      const updatedData: NotesData = {
        ...d,
        activeGroupId: groupId,
        activeTabId: group.tabs[0].id,
      };
      setData(updatedData);
    }
  };

  const handleAddGroup = async (name: string) => {
    if (!data) return;
    // Limit to maximum 2 groups
    if (data.groups.length >= 2) {
      toast.error('You can have at most 2 groups. Please delete a group before creating a new one.');
      return;
    }

    const newGroup: Group = {
      id: `group-${Date.now()}`,
      name,
      tabs: [
        {
          id: `tab-${Date.now()}`,
          name: 'Tab 1',
          notes: [],
        },
      ],
    };

    const d = data;
    const updatedData: NotesData = {
      ...d,
      groups: [...d.groups, newGroup],
      activeGroupId: newGroup.id,
      activeTabId: newGroup.tabs[0].id,
    };

    setData(updatedData);
    
    // Persist to database
    await persistNotesData(updatedData);
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!data) return;
    // Prevent deletion of work group
    if (groupId.startsWith('work-')) {
      toast.error('The "Work" group cannot be deleted.');
      return;
    }

    try {
      // Call API to delete group and all its notes
      const response = await fetch(`/api/notes/group?id=${groupId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to delete group:', error);
        toast.error('Failed to delete group. Please try again.');
        return;
      }

      // Update local state
      const filteredGroups = data.groups.filter((g) => g.id !== groupId);
      if (filteredGroups.length === 0) return;

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: filteredGroups,
        activeGroupId: filteredGroups[0].id,
        activeTabId: filteredGroups[0].tabs[0].id,
      };
      setData(updatedData);

      setDeletingGroupId(null);
    } catch (error) {
      console.error('Error deleting group:', error);
      toast.error('Failed to delete group. Please try again.');
    }
  };

  const handleUpdateGroupName = async (groupId: string, newName: string) => {
    if (!data) return;
    const updatedGroups = data.groups.map((g) =>
      g.id === groupId ? { ...g, name: newName } : g
    );

    const d = data;
    const updatedData: NotesData = {
      ...d,
      groups: updatedGroups,
    };

    setData(updatedData);
    
    // Persist to database
    await persistNotesData(updatedData);
  };

  // Tab Management
  const handleTabChange = (tabId: string) => {
    if (!data) return;
    const d = data;
    const updatedData: NotesData = {
      ...d,
      activeTabId: tabId,
    };
    setData(updatedData);
  };

  const handleAddTab = async () => {
    if (!data || !activeGroup || activeGroup.tabs.length >= 3) return;

    const newTab: Tab = {
      id: `tab-${Date.now()}`,
      name: `Tab ${activeGroup.tabs.length + 1}`,
      notes: [],
    };

    const updatedGroups = data.groups.map((g) =>
      g.id === data.activeGroupId
        ? { ...g, tabs: [...g.tabs, newTab] }
        : g
    );

    const d = data;
    const updatedData: NotesData = {
      ...d,
      groups: updatedGroups,
      activeTabId: newTab.id,
    };

    setData(updatedData);
    
    // Persist to database
    await persistNotesData(updatedData);
  };

  const handleDeleteTab = async (tabId: string) => {
    if (!data || !activeGroup || activeGroup.tabs.length <= 1) return;

    // Check if tab has notes
    const tabToDelete = activeGroup.tabs.find((t) => t.id === tabId);
    if (tabToDelete && tabToDelete.notes.length > 0) {
      setTabDeleteWarning(true);
      return;
    }

    const updatedTabs = activeGroup.tabs.filter((t) => t.id !== tabId);
    const updatedGroups = data.groups.map((g) =>
      g.id === data.activeGroupId ? { ...g, tabs: updatedTabs } : g
    );

    const d = data;
    const updatedData: NotesData = {
      ...d,
      groups: updatedGroups,
      activeTabId: updatedTabs[0].id,
    };

    setData(updatedData);
    
    // Persist to database
    await persistNotesData(updatedData);
  };

  const handleUpdateTabName = async (tabId: string, newName: string) => {
    if (!data || !activeGroup) return;

    const updatedTabs = activeGroup.tabs.map((t) =>
      t.id === tabId ? { ...t, name: newName } : t
    );
    const updatedGroups = data.groups.map((g) =>
      g.id === data.activeGroupId ? { ...g, tabs: updatedTabs } : g
    );

    const d = data;
    const updatedData: NotesData = {
      ...d,
      groups: updatedGroups,
    };

    setData(updatedData);
    
    // Persist to database
    await persistNotesData(updatedData);
  };

  // Note Management
  const handleAddNote = async (title: string, blocks: TextBlock[]) => {
    if (!data || !activeGroup || !activeTab) return;

    // Check note limit
    if (activeTab.notes.length >= 9) {
      toast.error('You can only create 9 notes per tab. Please delete a note before adding a new one.');
      return;
    }

    const newNote: Note = {
      id: `note-${Date.now()}`,
      title,
      blocks,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    try {
      // Create note via API
      const response = await fetch('/api/notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: newNote.id,
          title: newNote.title,
          blocks: newNote.blocks,
          groupId: activeGroup.id,
          tabId: activeTab.id,
          createdAt: newNote.createdAt,
          updatedAt: newNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to create note:', error);
        toast.error('Failed to create note. Please try again.');
        return;
      }

      // Update local state
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? { ...t, notes: [...t.notes, newNote] }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);
    } catch (error) {
      console.error('Error creating note:', error);
      toast.error('Failed to create note. Please try again.');
    }
  };

  const handleQuickAdd = async () => {
    if (!data || !activeGroup || !activeTab) return;

    // Check note limit
    if (activeTab.notes.length >= 9) {
      toast.error('You can only create 9 notes per tab. Please delete a note before adding a new one.');
      return;
    }

    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText.trim()) {
        console.log('Clipboard is empty');
        return;
      }

      // Auto-detect note type
      let noteType: NoteType = 'snippet';
      if (clipboardText.startsWith('http://') || clipboardText.startsWith('https://')) {
        noteType = 'link';
      }

      const block: TextBlock = {
        id: `block-${Date.now()}`,
        type: noteType,
        content: clipboardText.trim(),
        copyMode: 'passive',
        completed: false,
      };

      const newNote: Note = {
        id: `note-${Date.now()}`,
        title: `Note ${(activeTab.notes.length + 1)}`,
        blocks: [block],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      // Create note via API
      const response = await fetch('/api/notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: newNote.id,
          title: newNote.title,
          blocks: newNote.blocks,
          groupId: activeGroup.id,
          tabId: activeTab.id,
          createdAt: newNote.createdAt,
          updatedAt: newNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to create note:', error);
        toast.error('Failed to create note. Please try again.');
        return;
      }

      // Update local state
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? { ...t, notes: [...t.notes, newNote] }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);

      console.log('✓ Note created from clipboard');
    } catch (error) {
      console.error('Failed to read clipboard:', error);
    }
  };

  const handleAddBlock = async (noteId: string, type: NoteType, content: string, copyMode: CopyMode) => {
    if (!data || !activeTab) return;
    const newBlock: TextBlock = {
      id: `block-${Date.now()}`,
      type,
      content,
      copyMode,
      completed: type === 'todo' ? false : undefined,
    };

    // Find the note to update
    const noteToUpdate = activeTab.notes.find(n => n.id === noteId);
    if (!noteToUpdate) return;

    const updatedNote: Note = {
      ...noteToUpdate,
      blocks: [...noteToUpdate.blocks, newBlock],
      updatedAt: Date.now(),
    };

    try {
      // Update note via API
      const response = await fetch(`/api/notes/${noteId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: updatedNote.title,
          blocks: updatedNote.blocks,
          pin: updatedNote.pin,
          groupId: activeGroup?.id,
          tabId: activeTab?.id,
          createdAt: updatedNote.createdAt,
          updatedAt: updatedNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to update note:', error);
        toast.error('Failed to add block. Please try again.');
        return;
      }

      // Update local state
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? {
                  ...t,
                  notes: t.notes.map((n) =>
                    n.id === noteId ? updatedNote : n
                  ),
                }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);
    } catch (error) {
      console.error('Error adding block:', error);
      toast.error('Failed to add block. Please try again.');
    }
  };


  const handleUpdateNoteTitle = async (noteId: string, newTitle: string) => {
    if (!data || !activeTab) return;
    const noteToUpdate = activeTab.notes.find(n => n.id === noteId);
    if (!noteToUpdate) return;

    const updatedNote: Note = {
      ...noteToUpdate,
      title: newTitle,
      updatedAt: Date.now(),
    };

    try {
      // Update note title via API
      const response = await fetch(`/api/notes/${noteId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: updatedNote.title,
          blocks: updatedNote.blocks,
          pin: updatedNote.pin,
          groupId: activeGroup?.id,
          tabId: activeTab?.id,
          createdAt: updatedNote.createdAt,
          updatedAt: updatedNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to update note title:', error);
        toast.error('Failed to update note title. Please try again.');
        return;
      }

      // Update local state
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? {
                  ...t,
                  notes: t.notes.map((n) =>
                    n.id === noteId ? updatedNote : n
                  ),
                }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);
    } catch (error) {
      console.error('Error updating note title:', error);
      toast.error('Failed to update note title. Please try again.');
    }
  };

  const handleEditNote = async (updatedNote: Note) => {
    if (!data || !activeTab) return;
    // Validate pin value (must be between 1-4)
    if (updatedNote.pin != null && updatedNote.pin > 0) {
      if (updatedNote.pin > 4) {
        toast.error('Pin number must be between 1 and 4.');
        return;
      }
      
      // Validate pin uniqueness per tab
      const existingNoteWithPin = activeTab.notes.find(
        (n) => n.id !== updatedNote.id && n.pin === updatedNote.pin
      );
      if (existingNoteWithPin) {
        toast.error(`Pin ${updatedNote.pin} is already assigned to another note in this tab. Please choose a different pin number.`);
        return;
      }
      
      // Check total number of pinned notes (max 4)
      const currentPinnedCount = activeTab.notes.filter(
        (n) => n.id !== updatedNote.id && n.pin != null && n.pin > 0
      ).length || 0;
      
      if (currentPinnedCount >= 4) {
        toast.error('Maximum of 4 pins allowed per tab. Please remove a pin from another note first.');
        return;
      }
    }

    try {
      // Update note via API
      const response = await fetch(`/api/notes/${updatedNote.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: updatedNote.title,
          blocks: updatedNote.blocks,
          pin: updatedNote.pin,
          groupId: activeGroup?.id,
          tabId: activeTab?.id,
          createdAt: updatedNote.createdAt,
          updatedAt: updatedNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to update note:', error);
        toast.error('Failed to update note. Please try again.');
        return;
      }

      // Update local state
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? {
                  ...t,
                  notes: t.notes.map((n) =>
                    n.id === updatedNote.id ? updatedNote : n
                  ),
                }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);

      setEditingNote(null);
    } catch (error) {
      console.error('Error updating note:', error);
      toast.error('Failed to update note. Please try again.');
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!data) return;
    try {
      // Call DELETE API to soft delete the note
      const response = await fetch(`/api/notes?id=${noteId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to delete note:', error);
        toast.error('Failed to delete note. Please try again.');
        return;
      }

      // Update local state to remove the note from UI
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
              ...g,
              tabs: g.tabs.map((t) =>
                t.id === data.activeTabId
                  ? { ...t, notes: t.notes.filter((n) => n.id !== noteId) }
                  : t
              ),
            }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);

      setDeletingNoteId(null);
    } catch (error) {
      console.error('Error deleting note:', error);
      toast.error('Failed to delete note. Please try again.');
    }
  };

  const handleToggleTodo = async (noteId: string, blockId: string) => {
    if (!data || !activeTab) return;
    // Find the note to update
    const noteToUpdate = activeTab.notes.find(n => n.id === noteId);
    if (!noteToUpdate) return;

    const updatedNote: Note = {
      ...noteToUpdate,
      blocks: noteToUpdate.blocks.map((b) =>
        b.id === blockId && b.type === 'todo'
          ? { ...b, completed: !b.completed }
          : b
      ),
      updatedAt: Date.now(),
    };

    try {
      // Update note via API
      const response = await fetch(`/api/notes/${noteId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: updatedNote.title,
          blocks: updatedNote.blocks,
          pin: updatedNote.pin,
          groupId: activeGroup?.id,
          tabId: activeTab?.id,
          createdAt: updatedNote.createdAt,
          updatedAt: updatedNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to update note:', error);
        return;
      }

      // Update local state
      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? {
                  ...t,
                  notes: t.notes.map((n) =>
                    n.id === noteId ? updatedNote : n
                  ),
                }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);
    } catch (error) {
      console.error('Error toggling todo:', error);
    }
  };

  const handleBlockContextMenu = (e: React.MouseEvent, note: Note, block: TextBlock) => {
    e.preventDefault();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      note,
      block,
    });
  };

  const handleToggleEnvCopyTarget = (note: Note, block: TextBlock) => {
    const tabId = displayData.activeTabId;
    if (!tabId) return;
    if (envCopyBlockId === block.id) {
      setEnvCopyTarget(tabId, null);
      setEnvCopyBlockId(null);
      toast.success('Environment copy block cleared.');
    } else {
      setEnvCopyTarget(tabId, { noteId: note.id, blockId: block.id });
      setEnvCopyBlockId(block.id);
      toast.success('This block will be copied to your clipboard whenever the environment changes.');
    }
  };

  // Called by EnvironmentBar when the user picks a different environment:
  // copy the marked block's content with the new environment's variables resolved.
  const handleEnvironmentChange = (env: Environment | null) => {
    if (!activeTab) return;
    const target = getEnvCopyTarget(activeTab.id);
    if (!target) {
      toast.error('No block marked for environment copy. Right-click a block to mark one.');
      return;
    }

    const note = activeTab.notes.find((n) => n.id === target.noteId);
    const block = note?.blocks.find((b) => b.id === target.blockId);
    if (!note || !block) {
      // The marked block no longer exists — drop the stale target
      setEnvCopyTarget(activeTab.id, null);
      setEnvCopyBlockId(null);
      return;
    }

    const resolved = substituteVariables(block.content, env?.variables || {});
    copyToClipboard(resolved).then((ok) => {
      if (ok) {
        toast.success(`Copied "${note.title}" block (${env?.name || 'No Environment'}).`);
      } else {
        toast.error('Failed to copy block to clipboard.');
      }
    });
  };

  const handleEditBlock = async (updatedBlock: TextBlock) => {
    if (!editingBlock || !data || !activeGroup || !activeTab) return;

    const noteToUpdate = activeTab.notes.find((n) => n.id === editingBlock.note.id);
    if (!noteToUpdate) return;

    const updatedNote: Note = {
      ...noteToUpdate,
      blocks: noteToUpdate.blocks.map((b) =>
        b.id === editingBlock.block.id ? updatedBlock : b
      ),
      updatedAt: Date.now(),
    };

    try {
      const response = await fetch(`/api/notes/${updatedNote.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: updatedNote.title,
          blocks: updatedNote.blocks,
          pin: updatedNote.pin,
          groupId: activeGroup.id,
          tabId: activeTab.id,
          createdAt: updatedNote.createdAt,
          updatedAt: updatedNote.updatedAt,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        console.error('Failed to update block:', error);
        toast.error('Failed to update block. Please try again.');
        return;
      }

      const updatedGroups = data.groups.map((g) =>
        g.id === data.activeGroupId
          ? {
            ...g,
            tabs: g.tabs.map((t) =>
              t.id === data.activeTabId
                ? {
                  ...t,
                  notes: t.notes.map((n) =>
                    n.id === updatedNote.id ? updatedNote : n
                  ),
                }
                : t
            ),
          }
          : g
      );

      const d = data;
      const updatedData: NotesData = {
        ...d,
        groups: updatedGroups,
      };
      setData(updatedData);

      setEditingBlock(null);
    } catch (error) {
      console.error('Error updating block:', error);
      toast.error('Failed to update block. Please try again.');
    }
  };

  const handleDeleteBlock = async () => {
    if (!deletingBlock || !data || !activeGroup || !activeTab) return;

    const noteToUpdate = activeTab.notes.find((n) => n.id === deletingBlock.noteId);
    if (!noteToUpdate) return;

    const updatedNote: Note = {
      ...noteToUpdate,
      blocks: noteToUpdate.blocks.filter((b) => b.id !== deletingBlock.blockId),
      updatedAt: Date.now(),
    };

    try {
      const response = await fetch(`/api/notes/${updatedNote.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: updatedNote.title,
          blocks: updatedNote.blocks,
          pin: updatedNote.pin,
          groupId: activeGroup.id,
          tabId: activeTab.id,
          createdAt: updatedNote.createdAt,
          updatedAt: updatedNote.updatedAt,
        }),
      });

      if (!response.ok) {
        console.error('Failed to delete block:', await response.json());
        toast.error('Failed to delete block. Please try again.');
        return;
      }

      setData({
        ...data,
        groups: data.groups.map((g) =>
          g.id === data.activeGroupId
            ? {
              ...g,
              tabs: g.tabs.map((t) =>
                t.id === data.activeTabId
                  ? { ...t, notes: t.notes.map((n) => (n.id === updatedNote.id ? updatedNote : n)) }
                  : t
              ),
            }
            : g
        ),
      });

      // If the deleted block was the environment copy target, clear it
      if (deletingBlock.blockId === envCopyBlockId) {
        setEnvCopyTarget(data.activeTabId, null);
        setEnvCopyBlockId(null);
      }

      setDeletingBlock(null);
    } catch (error) {
      console.error('Error deleting block:', error);
      toast.error('Failed to delete block. Please try again.');
    }
  };

  return (
    <EnvironmentProvider>
    <div className="p-2 md:p-4 min-h-screen">
      <div className="w-full mx-auto">

        <EncryptionNotice />

        {/* Tab Bar - Moved above search */}
        {activeGroup && (
          <TabBar
            tabs={activeGroup.tabs}
            activeTabId={displayData.activeTabId}
            onTabChange={handleTabChange}
            onAddTab={handleAddTab}
            onDeleteTab={handleDeleteTab}
            onUpdateTabName={handleUpdateTabName}
          />
        )}

        {/* Search and Filter Bar */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <div className="flex-1 relative min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/50" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Projects..."
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-border bg-background/50 text-foreground placeholder:text-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all text-sm"
            />
          </div>
          {/* Filter button - Commented out for now */}
          {/* <button
            className={cn(
              "flex items-center justify-center w-10 h-10 rounded-lg border border-border bg-background/50 shrink-0",
              "hover:bg-foreground/10 transition-all"
            )}
            title="Filter"
          >
            <Filter className="w-4 h-4 text-foreground/70" />
          </button> */}
          {/* Grid/List View Toggle - Hidden on mobile */}
          <div className="hidden md:flex items-center gap-1 border border-border rounded-lg bg-background/50 p-1 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setViewMode('grid')}
              className={cn(
                "w-8 h-8 rounded p-0",
                viewMode === 'grid' && "bg-foreground/10"
              )}
              title="Grid view"
            >
              <Grid3x3 className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setViewMode('list')}
              className={cn(
                "w-8 h-8 rounded p-0",
                viewMode === 'list' && "bg-foreground/10"
              )}
              title="List view"
            >
              <List className="w-4 h-4" />
            </Button>
          </div>
          {/* Sort Button - Commented out for now */}
          {/* <div className="relative">
            <button
              onClick={() => setShowSortMenu(!showSortMenu)}
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-lg border border-border",
                "bg-background/50 hover:bg-foreground/10 transition-all font-medium"
              )}
            >
              {sortMode === 'custom' && <ArrowUpDown className="w-4 h-4" />}
              {sortMode === 'latest' && <ArrowDown className="w-4 h-4" />}
              {sortMode === 'oldest' && <ArrowUp className="w-4 h-4" />}
            </button>
            {showSortMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowSortMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-48 bg-background border border-border rounded-lg shadow-lg z-20 py-2">
                  <button
                    onClick={() => {
                      setSortMode('custom');
                      setShowSortMenu(false);
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2 hover:bg-foreground/5 transition-colors flex items-center gap-2",
                      sortMode === 'custom' && "bg-primary/10 text-primary"
                    )}
                  >
                    <ArrowUpDown className="w-4 h-4" />
                    Custom
                  </button>
                  <button
                    onClick={() => {
                      setSortMode('latest');
                      setShowSortMenu(false);
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2 hover:bg-foreground/5 transition-colors flex items-center gap-2",
                      sortMode === 'latest' && "bg-primary/10 text-primary"
                    )}
                  >
                    <ArrowDown className="w-4 h-4" />
                    Latest First
                  </button>
                  <button
                    onClick={() => {
                      setSortMode('oldest');
                      setShowSortMenu(false);
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2 hover:bg-foreground/5 transition-colors flex items-center gap-2",
                      sortMode === 'oldest' && "bg-primary/10 text-primary"
                    )}
                  >
                    <ArrowUp className="w-4 h-4" />
                    Oldest First
                  </button>
                </div>
              </>
            )}
          </div> */}
          <Button
            variant="outline"
            size="icon"
            onClick={async () => {
              setIsRefreshing(true);
              try {
                await loadData(true);
              } finally {
                setIsRefreshing(false);
              }
            }}
            isLoading={isRefreshing}
            title="Refresh"
          >
            <RefreshCw className={cn("w-4 h-4", isRefreshing && "animate-spin")} />
          </Button>
          {/* Add New Button */}
          <Button
            onClick={() => {
              if (isNoteLimitReached) {
                toast.error('You can only create 9 notes per tab. Please delete a note before adding a new one.');
                return;
              }
              setShowAddNoteModal(true);
            }}
            disabled={isNoteLimitReached}
            title={isNoteLimitReached ? "Note limit reached (9 notes per tab)" : "Add New Note (Ctrl+K)"}
          >
            <Plus className="w-4 h-4" />
            <span>Add New...</span>
            <span className="text-xs opacity-80 hidden md:inline ml-1">^K</span>
          </Button>
          <GroupSelector
            groups={displayData.groups}
            activeGroupId={displayData.activeGroupId}
            onGroupChange={handleGroupChange}
            onAddGroup={handleAddGroup}
            onDeleteGroup={(groupId) => setDeletingGroupId(groupId)}
            onUpdateGroupName={handleUpdateGroupName}
          />
          <EnvironmentBar onEnvironmentChange={handleEnvironmentChange} onCopyHotkey={handleEnvironmentChange} />
        </div>

        {/* Notes List */}
        {activeTab && (
          <NotesList
            notes={sortedNotes}
            viewMode={viewMode}
            isLoading={isLoading}
            onEditNote={setEditingNote}
            onDeleteNote={setDeletingNoteId}
            onUpdateTitle={handleUpdateNoteTitle}
            onAddBlock={handleAddBlock}
            onToggleTodo={handleToggleTodo}
            onBlockContextMenu={handleBlockContextMenu}
            envCopyBlockId={envCopyBlockId}
          />
        )}

        {/* Modals */}
        <AddNoteModal
          isOpen={showAddNoteModal}
          onAdd={handleAddNote}
          onQuickAdd={handleQuickAdd}
          onCancel={() => setShowAddNoteModal(false)}
        />
        <NoteEditModal
          isOpen={!!editingNote}
          note={editingNote}
          onSave={handleEditNote}
          onCancel={() => setEditingNote(null)}
          tabNotes={activeTab?.notes || []}
        />

        <ConfirmDialog
          isOpen={!!deletingNoteId}
          title="Delete Note"
          message="Are you sure you want to delete this note? This action cannot be undone."
          onConfirm={() => deletingNoteId && handleDeleteNote(deletingNoteId)}
          onCancel={() => setDeletingNoteId(null)}
        />

        {/* Block Edit Modal */}
        <BlockEditModal
          isOpen={!!editingBlock}
          block={editingBlock?.block || null}
          onSave={handleEditBlock}
          onCancel={() => setEditingBlock(null)}
        />

        <NoteFocusModal
          note={focusedNote ?? null}
          envCopyBlockId={envCopyBlockId}
          onToggleTodo={handleToggleTodo}
          onContextMenu={handleBlockContextMenu}
          onClose={() => setFocusedNoteId(null)}
        />

        {/* Block Delete Confirmation */}
        <ConfirmDialog
          isOpen={!!deletingBlock}
          title="Delete Block"
          message="Are you sure you want to delete this block? This action cannot be undone."
          onConfirm={handleDeleteBlock}
          onCancel={() => setDeletingBlock(null)}
        />

        {/* Tab Delete Warning */}
        <ConfirmDialog
          isOpen={tabDeleteWarning}
          title="Cannot Delete Tab"
          message="This tab contains notes and cannot be deleted. Please remove all notes from the tab before deleting it."
          onConfirm={() => setTabDeleteWarning(false)}
          onCancel={() => setTabDeleteWarning(false)}
        />

        {/* Context Menu */}
        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            onEdit={() => {
              setEditingBlock({ note: contextMenu.note, block: contextMenu.block });
              setContextMenu(null);
            }}
            onFocus={() => {
              setFocusedNoteId(contextMenu.note.id);
              setContextMenu(null);
            }}
            onDelete={() => {
              setDeletingBlock({ noteId: contextMenu.note.id, blockId: contextMenu.block.id });
              setContextMenu(null);
            }}
            isEnvCopyTarget={contextMenu.block.id === envCopyBlockId}
            onToggleEnvCopyTarget={() => handleToggleEnvCopyTarget(contextMenu.note, contextMenu.block)}
            onClose={() => setContextMenu(null)}
          />
        )}

        {/* Delete Group Confirmation Dialog */}
        <ConfirmDialog
          isOpen={!!deletingGroupId}
          title="Delete Group"
          message="Are you sure you want to delete this group? All notes in this group will be permanently deleted. This action cannot be undone."
          onConfirm={() => deletingGroupId && handleDeleteGroup(deletingGroupId)}
          onCancel={() => setDeletingGroupId(null)}
          showCancel={true}
          confirmText="Delete"
          destructive={true}
        />
      </div>
    </div>
    </EnvironmentProvider>
  );
}

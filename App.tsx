import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, ChangeEvent, ClipboardEvent } from 'react';
import { 
  auth, signInWithGoogle, logout, 
  getFolders, createFolder, renameFolder, deleteFolderRecursive, getAllFolders, moveFolder, Folder,
  getNotes, createNote, updateNote, deleteNote, getNote, Note, NoteSection,
  db
} from './firebase';
import { doc, collection, setDoc } from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LogIn, LogOut, LayoutDashboard, User as UserIcon, Loader2, 
  Folder as FolderIcon, Plus, ChevronRight, ArrowLeft, MoreVertical, 
  Edit2, Trash2, X, Check, FileText, Eye, Save, Image as ImageIcon,
  Settings as SettingsIcon, ChevronLeft, GripVertical, Type, Maximize, Minimize, Menu,
  AlignLeft, AlignCenter, AlignRight, Square, Download, Upload, FileJson,
  Cloud, CloudOff, Undo, Redo, CloudUpload
} from 'lucide-react';
import { cn } from './lib/utils';
import { marked } from 'marked';
import TurndownService from 'turndown';

// --- Custom UI Components ---

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: 'danger' | 'primary';
}

const ConfirmModal = ({ isOpen, title, message, confirmLabel = "Delete", cancelLabel = "Cancel", onConfirm, onCancel, variant = 'danger' }: ConfirmModalProps) => (
  <AnimatePresence>
    {isOpen && (
      <div 
        className="fixed inset-0 z-[99999] flex items-center justify-center p-4"
        style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}
        onClick={onCancel}
      >
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="w-full max-w-md bg-[#1a1a1c] border border-white/10 rounded-2xl p-6 shadow-2xl relative"
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={onCancel} className="absolute top-4 right-4 text-text/40 hover:text-white"><X className="w-5 h-5" /></button>
          <h3 className="text-xl font-bold text-white mb-2">{title}</h3>
          <p className="text-text/60 mb-8">{message}</p>
          <div className="flex justify-end gap-3">
            <button onClick={onCancel} className="px-6 py-2 rounded-xl hover:bg-white/5 transition-colors text-sm font-medium">{cancelLabel}</button>
            <button 
              onClick={onConfirm} 
              className={cn(
                "px-6 py-2 rounded-xl transition-colors text-sm font-medium",
                variant === 'danger' ? "bg-red-500 text-white hover:bg-red-600" : "bg-accent text-black hover:bg-accent/90"
              )}
            >
              {confirmLabel}
            </button>
          </div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

interface PromptModalProps {
  isOpen: boolean;
  title: string;
  defaultValue: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

const PromptModal = ({ isOpen, title, defaultValue, onConfirm, onCancel }: PromptModalProps) => {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => setValue(defaultValue), [defaultValue]);
  
  return (
    <AnimatePresence>
      {isOpen && (
        <div 
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}
          onClick={onCancel}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="w-full max-w-md bg-[#1a1a1c] border border-white/10 rounded-2xl p-6 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={onCancel} className="absolute top-4 right-4 text-text/40 hover:text-white"><X className="w-5 h-5" /></button>
            <h3 className="text-xl font-bold text-white mb-6">{title}</h3>
            <input 
              autoFocus
              type="text" 
              value={value} 
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onConfirm(value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl p-3 mb-8 outline-none focus:border-accent transition-colors"
            />
            <div className="flex justify-end gap-3">
              <button onClick={onCancel} className="px-6 py-2 rounded-xl hover:bg-white/5 transition-colors text-sm font-medium">Cancel</button>
              <button onClick={() => onConfirm(value)} className="px-6 py-2 rounded-xl bg-accent text-black hover:bg-accent/90 transition-colors text-sm font-bold">Save</button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

// Rendering Helper
const renderContent = (text: string) => {
  if (!text) return '';
  
  try {
    let processedText = text;
    const mathBlocks: string[] = [];

    // Step 1: Use regex to extract all $$...$$, $...$, and \begin{...}\end{...} blocks.
    // Replace them with a simple unique placeholder like MATH_PLACEHOLDER_N.
    
    // Extract $$...$$
    processedText = processedText.replace(/\$\$([\s\S]+?)\$\$/g, (match) => {
      const id = `MATH_PLACEHOLDER_${mathBlocks.length}`;
      mathBlocks.push(match);
      return id;
    });

    // Extract \begin{...}...\end{...}
    processedText = processedText.replace(/\\begin\{([\s\S]+?)\}([\s\S]+?)\\end\{\1\}/g, (match) => {
      const id = `MATH_PLACEHOLDER_${mathBlocks.length}`;
      mathBlocks.push(match);
      return id;
    });

    // Extract \[...\]
    processedText = processedText.replace(/\\\[([\s\S]+?)\\\]/g, (match) => {
      const id = `MATH_PLACEHOLDER_${mathBlocks.length}`;
      mathBlocks.push(match);
      return id;
    });

    // Extract \(...\)
    processedText = processedText.replace(/\\\(([\s\S]+?)\\\)/g, (match) => {
      const id = `MATH_PLACEHOLDER_${mathBlocks.length}`;
      mathBlocks.push(match);
      return id;
    });

    // Extract $...$
    processedText = processedText.replace(/\$([^\$\n]+?)\$/g, (match) => {
      const id = `MATH_PLACEHOLDER_${mathBlocks.length}`;
      mathBlocks.push(match);
      return id;
    });

    // Step 2: Run marked.parse() on the remaining text.
    let html = marked.parse(processedText, { async: false }) as string;

    // Step 3: Loop through the placeholders and inject the RAW math strings back into the HTML.
    mathBlocks.forEach((rawMath, i) => {
      html = html.replace(`MATH_PLACEHOLDER_${i}`, rawMath);
    });

    // Step 4: Hide leaked image references if any
    html = html.replace(/!\[Pasted Image\]\[img_\d+\]/g, '<span class="hidden-image-ref">$&</span>');

    // Step 5: Responsive Horizontal Tables
    const responsiveHtml = html.replace(/<table/g, '<div class="table-wrapper"><table').replace(/<\/table>/g, '</table></div>');

    return responsiveHtml;
  } catch (e) {
    return text;
  }
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Navigation State
  const [allFolders, setAllFolders] = useState<Folder[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [path, setPath] = useState<Folder[]>([]);
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  
  // UI State
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [movingFolder, setMovingFolder] = useState<Folder | null>(null);
  const [movingNote, setMovingNote] = useState<Note | null>(null);

  const handleRenameNote = async (noteId: string) => {
    const note = notes.find(n => n.id === noteId);
    setPromptModal({
      isOpen: true,
      title: "Rename Note",
      defaultValue: note?.title || "",
      onConfirm: async (newTitle) => {
        if (newTitle && user) {
          const trimmedTitle = newTitle.trim();
          await updateNote(user.uid, noteId, { title: trimmedTitle });
          fetchItems(user.uid, currentParentId);
        }
        setPromptModal(null);
      }
    });
  };

  const handleMoveNote = async (noteId: string, newFolderId: string | null) => {
    if (!user) return;
    await updateNote(user.uid, noteId, { folderId: newFolderId });
    setMovingNote(null);
    fetchItems(user.uid, currentParentId);
  };
  const [isCreating, setIsCreating] = useState<'folder' | 'note' | null>(null);
  const [createParentId, setCreateParentId] = useState<string | null>(null);
  const [createLevel, setCreateLevel] = useState<number>(1);
  const [newItemName, setNewItemName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'local' | 'syncing' | 'error'>('synced');

  // Modal State
  const [confirmModal, setConfirmModal] = useState<{ 
    isOpen: boolean, 
    title: string, 
    message: string, 
    confirmLabel?: string, 
    cancelLabel?: string, 
    variant?: 'danger' | 'primary',
    onConfirm: () => void 
  } | null>(null);
  const [promptModal, setPromptModal] = useState<{ isOpen: boolean, title: string, defaultValue: string, onConfirm: (value: string) => void } | null>(null);

  const fetchItems = useCallback(async (uid: string, parentId: string | null) => {
    const allFolderData = await getAllFolders(uid);
    setAllFolders(allFolderData);
    
    // Filter folders for current view (legacy compatibility or specific view)
    const folderData = allFolderData.filter(f => f.parentId === parentId);
    setFolders(folderData);
    
    if (parentId) {
      const noteData = await getNotes(uid, parentId);
      setNotes(noteData);
    } else {
      setNotes([]);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (currentUser) {
        fetchItems(currentUser.uid, currentParentId);
        
        // Deep Linking: Check for noteId in URL
        const params = new URLSearchParams(window.location.search);
        const noteId = params.get('noteId');
        if (noteId && !selectedNote) {
          const note = await getNote(currentUser.uid, noteId);
          if (note) {
            setSelectedNote(note);
          }
        }
      }
    }, (err) => {
      console.error("Auth State Observer Error:", err);
      setError("Failed to initialize authentication.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [fetchItems, currentParentId]);

  const handleSignIn = async () => {
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError("Sign-in failed. Please try again.");
    }
  };

  const handleSignOut = async () => {
    try {
      await logout();
      setFolders([]);
      setNotes([]);
      setPath([]);
      setCurrentParentId(null);
      setSelectedNote(null);
    } catch (err) {
      console.error("Sign-out Error:", err);
    }
  };

  const handleCreateItem = async () => {
    if (!user || !newItemName.trim()) return;
    
    if (isCreating === 'folder') {
      const level = createLevel;
      if (level > 3) {
        alert("Maximum depth of 3 levels reached.");
        return;
      }
      await createFolder(user.uid, newItemName.trim(), createParentId, level);
    } else if (isCreating === 'note') {
      await createNote(user.uid, currentParentId!, newItemName.trim());
    }

    setNewItemName('');
    setIsCreating(null);
    setCreateParentId(null);
    setCreateLevel(1);
    fetchItems(user.uid, currentParentId);
  };

  const handleRenameFolder = async (folderId: string) => {
    const folder = allFolders.find(f => f.id === folderId);
    setPromptModal({
      isOpen: true,
      title: "Rename Folder",
      defaultValue: folder?.name || "",
      onConfirm: async (newName) => {
        if (newName && user) {
          const trimmedName = newName.trim();
          setAllFolders(prev => prev.map(f => f.id === folderId ? { ...f, name: trimmedName } : f));
          await renameFolder(user.uid, folderId, trimmedName);
          fetchItems(user.uid, currentParentId);
        }
        setPromptModal(null);
      }
    });
  };

  const handleMoveFolder = async (folderId: string, newParentId: string | null) => {
    if (!user) return;
    
    // Calculate new level
    let newLevel = 1;
    if (newParentId) {
      const parent = allFolders.find(f => f.id === newParentId);
      if (parent) {
        newLevel = parent.level + 1;
      }
    }

    if (newLevel > 3) {
      alert("Cannot move folder here. Maximum depth of 3 levels reached.");
      return;
    }

    // Optimistic Update
    setAllFolders(prev => prev.map(f => f.id === folderId ? { ...f, parentId: newParentId, level: newLevel } : f));
    setMovingFolder(null);
    await moveFolder(user.uid, folderId, newParentId, newLevel);
    fetchItems(user.uid, currentParentId);
  };

  const handleDeleteFolder = async (folderId: string) => {
    if (!user) return;
    setConfirmModal({
      isOpen: true,
      title: "Delete Folder",
      message: "Are you sure you want to delete this folder and all its contents? This action cannot be undone.",
      onConfirm: async () => {
        try {
          const folderIdsToDelete = new Set<string>();
          const findIds = (id: string) => {
            folderIdsToDelete.add(id);
            allFolders.filter(f => f.parentId === id).forEach(child => findIds(child.id));
          };
          findIds(folderId);
          
          await deleteFolderRecursive(user.uid, folderId);
          
          setAllFolders(prev => prev.filter(f => !folderIdsToDelete.has(f.id)));
          
          if (selectedNote && folderIdsToDelete.has(selectedNote.folderId)) {
            setSelectedNote(null);
          }
          
          fetchItems(user.uid, currentParentId);
          setConfirmModal(null);
        } catch (error: any) {
          alert("Failed to delete from database: " + error.message);
        }
      },
      onCancel: () => setConfirmModal(null)
    });
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!user) return;
    setConfirmModal({
      isOpen: true,
      title: "Delete Note",
      message: "Are you sure you want to delete this note? This action cannot be undone.",
      onConfirm: async () => {
        try {
          await deleteNote(user.uid, noteId);
          
          setNotes(prev => prev.filter(n => n.id !== noteId));
          
          if (selectedNote && selectedNote.id === noteId) {
            setSelectedNote(null);
          }
          
          fetchItems(user.uid, currentParentId);
          setConfirmModal(null);
        } catch (error: any) {
          alert("Failed to delete from database: " + error.message);
        }
      },
      onCancel: () => setConfirmModal(null)
    });
  };

  const toggleFolder = (folderId: string) => {
    const newExpanded = new Set(expandedFolders);
    if (newExpanded.has(folderId)) {
      newExpanded.delete(folderId);
    } else {
      newExpanded.add(folderId);
    }
    setExpandedFolders(newExpanded);
  };

  const FolderTreeItem = React.memo(({ folder, level }: { folder: Folder, level: number, key?: string }) => {
    const children = allFolders.filter(f => f.parentId === folder.id);
    const isExpanded = expandedFolders.has(folder.id);
    const hasChildren = children.length > 0;

    return (
      <div key={folder.id} className="w-full flex flex-col">
        {/* Row UI */}
        <div 
          onClick={() => {
            if (hasChildren) toggleFolder(folder.id);
            navigateToFolder(folder);
          }}
          className={cn(
            "folder-item group",
            level === 1 && "folder-indent-level-1",
            level === 2 && "folder-indent-level-2"
          )}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-5 h-5 flex items-center justify-center shrink-0">
              {hasChildren && (
                <ChevronRight 
                  className={cn(
                    "w-4 h-4 text-neutral-500 transition-transform duration-300", 
                    isExpanded && "rotate-90"
                  )} 
                />
              )}
            </div>
            
            <FolderIcon className={cn(
              "w-4 h-4 shrink-0",
              level === 0 ? "text-blue-400" : level === 1 ? "text-purple-400" : "text-amber-400"
            )} strokeWidth={2.5} />
            
            <div className="flex flex-col min-w-0">
              <span className="folder-title truncate">
                {folder.name}
              </span>
            </div>
          </div>

          {/* Action Buttons - 2X Bold Minimalist Icons */}
          <div className="relative flex items-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
            {level < 2 && (
              <button 
                onClick={(e) => { 
                  e.stopPropagation(); 
                  setIsCreating('folder'); 
                  setCreateParentId(folder.id); 
                  setCreateLevel(level + 1); 
                }}
                className="admin-action-btn hover:text-blue-400"
                title="Add Subfolder"
              >
                <Plus size={20} strokeWidth={4} />
              </button>
            )}
              <button 
                onClick={(e) => { e.stopPropagation(); handleRenameFolder(folder.id); }}
                className="admin-action-btn hover:text-amber-400"
                title="Rename Folder"
              >
                <Edit2 size={20} strokeWidth={4} />
              </button>
              <button 
                onClick={(e) => { e.stopPropagation(); setMovingFolder(folder); }}
                className="admin-action-btn hover:text-blue-400"
                title="Move Folder"
              >
                <GripVertical size={20} strokeWidth={4} />
              </button>
              <button 
                onClick={(e) => { e.stopPropagation(); handleDeleteFolder(folder.id); }}
                className="admin-action-btn hover:text-red-400"
                title="Delete Folder"
              >
                <Trash2 size={20} strokeWidth={4} />
              </button>
          </div>
        </div>

        {/* Children Accordion - Grid Transition for Anti-Flickering */}
        <div className={cn(
          "grid transition-all duration-300 ease-in-out",
          isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}>
          <div className="overflow-hidden">
            <div className="flex flex-col gap-1 mb-2">
              {children.map(child => (
                <FolderTreeItem key={child.id} folder={child} level={level + 1} />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  });

  const navigateToFolder = (folder: Folder) => {
    // Find full path to this folder
    const newPath: Folder[] = [];
    let current: Folder | undefined = folder;
    while (current) {
      newPath.unshift(current);
      current = allFolders.find(f => f.id === current?.parentId);
    }
    setPath(newPath);
    setCurrentParentId(folder.id);
    setSelectedNote(null);
    setIsEditingNote(false);
  };

  const navigateBack = () => {
    if (selectedNote) {
      setSelectedNote(null);
      setIsEditingNote(false);
      window.history.pushState({}, '', window.location.pathname);
      return;
    }
    if (path.length === 0) return;
    const newPath = path.slice(0, -1);
    const newParentId = newPath.length > 0 ? newPath[newPath.length - 1].id : null;
    setPath(newPath);
    setCurrentParentId(newParentId);
  };

  const navigateToBreadcrumb = (index: number) => {
    setSelectedNote(null);
    setIsEditingNote(false);
    window.history.pushState({}, '', window.location.pathname);
    if (index === -1) {
      setPath([]);
      setCurrentParentId(null);
    } else {
      const newPath = path.slice(0, index + 1);
      const folder = newPath[newPath.length - 1];
      setPath(newPath);
      setCurrentParentId(folder.id);
    }
  };

  // Note Section Logic
  const handleSaveNote = async (sections: NoteSection[]) => {
    if (!user || !selectedNote) return;
    
    const contentString = JSON.stringify(sections);
    const sizeInBytes = new TextEncoder().encode(contentString).length;
    const sizeInMB = sizeInBytes / (1024 * 1024);

    if (sizeInMB < 1 && !selectedNote.id.startsWith('vault_')) {
      setSyncStatus('syncing');
      try {
        await updateNote(user.uid, selectedNote.id, { sections });
        setSelectedNote({ ...selectedNote, sections });
        setSyncStatus('synced');
      } catch (err) {
        if (err instanceof Error && err.message.includes('1048576')) {
          alert("Note is too large to save to Cloud. Please use 'Download Markdown' instead.");
        }
        setSyncStatus('error');
      }
    } else {
      setSelectedNote({ ...selectedNote, sections });
      setSyncStatus('local');
    }
  };

  const handleExportVault = (note: Note, currentSectionIndex: number = 0) => {
    setConfirmModal({
      isOpen: true,
      title: "Export Vault",
      message: "Export ALL sections as a single Note Vault? Click 'All Sections' for full export, or 'Current Only' for just this section.",
      confirmLabel: "All Sections",
      cancelLabel: "Current Only",
      variant: "primary",
      onConfirm: () => {
        executeExport(note, note.sections);
        setConfirmModal(null);
      }
    });

    // Helper to avoid duplication
    const executeExport = (note: Note, sectionsToExport: NoteSection[]) => {
      const vaultData = {
        title: note.title,
        sections: sectionsToExport,
        exportedAt: Date.now(),
        appVersion: '1.0'
      };
      const blob = new Blob([JSON.stringify(vaultData)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${note.title || 'Exported_Note'}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };
  };

  const handleImportVault = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const vaultData = JSON.parse(event.target?.result as string);
        if (vaultData.title && vaultData.sections && Array.isArray(vaultData.sections)) {
          const contentString = JSON.stringify(vaultData.sections);
          const sizeInBytes = new TextEncoder().encode(contentString).length;
          const sizeInMB = sizeInBytes / (1024 * 1024);

          // Identity Restoration
          const importedNote: Note = {
            id: `vault_${Date.now()}`,
            title: vaultData.title,
            sections: vaultData.sections,
            folderId: 'vault',
            createdAt: vaultData.exportedAt || Date.now(),
            isLocalOnly: true
          };
          
          setSelectedNote(importedNote);
          setIsEditingNote(false);
          setSyncStatus(sizeInMB >= 1 ? 'local' : 'synced');
          
          // UI Feedback
          alert("Vault Imported Successfully! Identity Restored.");
        } else {
          alert("Invalid Vault structure.");
        }
      } catch (err) {
        alert("Failed to parse Vault file.");
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleKeepNote = async () => {
    if (!user || !selectedNote) return;
    try {
      let targetFolderId = currentParentId;
      if (!targetFolderId) {
        const importedFolder = allFolders.find(f => f.name === "Imported Notes" && f.parentId === null);
        if (importedFolder) {
          targetFolderId = importedFolder.id;
        } else {
          const newFolder = await createFolder(user.uid, "Imported Notes", null, 0);
          if (newFolder) {
            targetFolderId = newFolder.id;
            setAllFolders(prev => [...prev, newFolder]);
            setFolders(prev => [...prev, newFolder]);
          } else {
            throw new Error("Failed to create Imported Notes folder");
          }
        }
      }

      const newNoteRef = doc(collection(db, `users/${user.uid}/notes`));
      const noteToSave = { ...selectedNote, id: newNoteRef.id, folderId: targetFolderId };
      delete noteToSave.isLocalOnly; // Remove temp flag
      
      await setDoc(newNoteRef, noteToSave);
      
      // Update local state to reflect it is now a Cloud note
      if (currentParentId === targetFolderId) {
        setNotes(prev => [...prev, noteToSave]);
      }
      setSelectedNote(noteToSave); 
      alert("Note saved to cloud successfully!");
    } catch (error: any) {
      if (error.code === 'resource-exhausted' || error.message.includes('byte')) {
        alert("Error: Note is too large (>1MB limit) to save to the Cloud. Please keep it backed up as a local file.");
      } else {
        alert("Failed to save: " + error.message);
      }
    }
  };

  const handlePaste = async (e: ClipboardEvent, currentContent: string, setContent: (val: string) => void) => {
    const items = e.clipboardData.items;
    let hasImage = false;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        hasImage = true;
        e.preventDefault();
        const file = items[i].getAsFile();
        if (!file) return;

        setIsUploading(true);
        const reader = new FileReader();
        reader.onload = (event) => {
          const base64String = event.target?.result as string;
          const refId = `img_${Date.now()}`;
          const imageTag = `![Pasted Image][${refId}]`;
          const referenceDefinition = `\n\n[${refId}]: ${base64String}\n`;
          
          // Insert at cursor position
          const textarea = e.target as HTMLTextAreaElement;
          const start = textarea.selectionStart;
          const end = textarea.selectionEnd;
          
          // 1. Insert 'imageTag' exactly at the user's current cursor position in the textarea.
          // 2. Append 'referenceDefinition' to the VERY END of the textarea's entire value.
          // 3. Update the state/Firestore with the new combined text.
          const newContent = currentContent.substring(0, start) + imageTag + currentContent.substring(end) + referenceDefinition;
          setContent(newContent);
          setIsUploading(false);
        };
        reader.onerror = () => {
          alert("Failed to read image file.");
          setIsUploading(false);
        };
        reader.readAsDataURL(file);
        return; // Exit after handling image
      }
    }

    // If no image was pasted, intercept HTML to preserve formatting
    if (!hasImage) {
      const html = e.clipboardData.getData('text/html');
      if (html) {
        e.preventDefault();
        const turndownService = new TurndownService({
          headingStyle: 'atx',
          codeBlockStyle: 'fenced'
        });
        
        const markdown = turndownService.turndown(html);
        
        const textarea = e.target as HTMLTextAreaElement;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        
        const newContent = currentContent.substring(0, start) + markdown + currentContent.substring(end);
        setContent(newContent);
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-bg">
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}>
          <Loader2 className="w-8 h-8 text-accent" />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="app-container min-h-screen bg-bg text-text font-sans selection:bg-accent/30">
      <AnimatePresence mode="wait">
        {!user ? (
          <motion.div
            key="login"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="flex flex-col items-center justify-center min-h-screen p-6"
          >
            <div className="max-w-md w-full text-center space-y-8">
              <div className="space-y-4">
                <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="w-20 h-20 bg-accent/10 rounded-3xl flex items-center justify-center mx-auto">
                  <LayoutDashboard className="w-10 h-10 text-accent" />
                </motion.div>
                <h1 className="text-4xl font-bold tracking-tight text-white">Uni.Note</h1>
                <p className="text-text/60 text-lg">Your personalized student knowledge base.</p>
              </div>
              <button onClick={handleSignIn} className="w-full py-4 px-6 rounded-2xl bg-white text-black font-semibold flex items-center justify-center gap-3 transition-all hover:bg-white/90 active:scale-[0.98] shadow-lg shadow-white/5">
                <LogIn className="w-5 h-5" /> Sign in with Google
              </button>
              {error && <p className="text-red-400 text-sm bg-red-400/10 py-2 px-4 rounded-lg">{error}</p>}
            </div>
          </motion.div>
        ) : (
          <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="p-4 md:p-8 min-h-screen flex flex-col">
            <header className="top-header-bar py-6 border-b border-white/5">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full overflow-hidden border border-accent/20">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt={user.displayName || 'User'} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-full h-full bg-accent/10 flex items-center justify-center"><UserIcon className="w-5 h-5 text-accent" /></div>
                  )}
                </div>
                <div className="hidden sm:block">
                  <h2 className="text-sm font-semibold text-white">{user.displayName}</h2>
                  <p className="text-text/40 text-xs">{user.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 ml-auto">
                {!selectedNote && (
                  <>
                    <label className="action-pill-button">
                      <Upload className="w-4 h-4" /> Import
                      <input type="file" accept=".json" onChange={handleImportVault} className="hidden" />
                    </label>
                    <button
                      onClick={() => {
                        setIsCreating('folder');
                        setCreateParentId(null);
                        setCreateLevel(1);
                      }}
                      disabled={path.length >= 3}
                      className="action-pill-button disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" /> Folder
                    </button>
                    {path.length > 0 && (
                      <button
                        onClick={() => setIsCreating('note')}
                        className="action-pill-button bg-accent text-black border-none"
                      >
                        <Plus className="w-4 h-4" /> Note
                      </button>
                    )}
                  </>
                )}
                <button onClick={handleSignOut} className="p-2 rounded-xl bg-white/5 hover:bg-white/10 transition-colors" title="Sign Out">
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Navigation Bar */}
            <div className="flex items-center gap-2 py-4 overflow-x-auto no-scrollbar">
              {(path.length > 0 || selectedNote) && (
                <button onClick={navigateBack} className="p-2 rounded-lg hover:bg-white/5 transition-colors mr-2">
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              
              <div className="flex items-center text-sm font-medium whitespace-nowrap">
                <button onClick={() => navigateToBreadcrumb(-1)} className={cn("hover:text-accent transition-colors", path.length === 0 && !selectedNote ? "text-accent" : "text-text/40")}>Home</button>
                {path.map((folder, idx) => (
                  <div key={folder.id} className="flex items-center">
                    <ChevronRight className="w-4 h-4 mx-1 text-text/20" />
                    <button onClick={() => navigateToBreadcrumb(idx)} className={cn("hover:text-accent transition-colors max-w-[120px] truncate", idx === path.length - 1 && !selectedNote ? "text-accent" : "text-text/40")}>{folder.name}</button>
                  </div>
                ))}
                {selectedNote && (
                  <div className="flex items-center">
                    <ChevronRight className="w-4 h-4 mx-1 text-text/20" />
                    <span className="text-accent max-w-[120px] truncate">{selectedNote.title}</span>
                  </div>
                )}
              </div>
              
              {selectedNote?.isLocalOnly && (
                <button onClick={handleKeepNote} className="keep-note-btn ml-auto shrink-0">
                  <CloudUpload size={16} /> Keep Note
                </button>
              )}
            </div>

            <main className="flex-1 py-6">
              <AnimatePresence mode="popLayout">
                {isCreating && (
                  <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="mb-6 p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3">
                    {isCreating === 'folder' ? <FolderIcon className="w-5 h-5 text-accent" /> : <FileText className="w-5 h-5 text-accent" />}
                    <input autoFocus type="text" placeholder={`${isCreating === 'folder' ? 'Folder' : 'Note'} name...`} value={newItemName} onChange={(e) => setNewItemName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleCreateItem()} className="flex-1 bg-transparent border-none outline-none text-sm" />
                    <div className="flex items-center gap-2">
                      <button onClick={() => setIsCreating(null)} className="p-2 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all"><X className="w-5 h-5" /></button>
                      <button onClick={handleCreateItem} className="p-2 hover:text-accent hover:bg-accent/10 rounded-lg transition-all"><Check className="w-5 h-5" /></button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {!selectedNote ? (
                <>
                  {/* Hero Section */}
                  {path.length === 0 && (
                    <div className="mb-16 p-12 rounded-[2rem] bg-gradient-to-br from-accent/10 to-transparent border border-accent/20">
                      <h1 className="text-5xl font-bold text-white mb-4">Welcome to Uni.Note</h1>
                      <p className="text-text-muted text-lg max-w-lg mb-8">
                        Your personal knowledge base, powered by Gemini. Organize your thoughts, research, and projects in one place.
                      </p>
                      <button
                        onClick={() => setIsCreating('folder')}
                        className="flex items-center gap-2 py-3 px-6 rounded-2xl bg-accent text-black text-sm font-bold hover:bg-accent/90 transition-all shadow-lg shadow-accent/20"
                      >
                        <Plus className="w-4 h-4" /> Create your first folder
                      </button>
                    </div>
                  )}

                  {/* Folder Tree Section - Hide if in Level 3 Folder */}
                  {path.length < 3 && (
                    <div className="mb-12">
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-[10px] font-bold text-neutral-500 uppercase tracking-[0.2em]">Knowledge Base</h3>
                        <div className="h-[1px] flex-1 bg-neutral-800/50 ml-4"></div>
                      </div>
                      <div className="space-y-2">
                        {allFolders.filter(f => !f.parentId).map(folder => (
                          <FolderTreeItem key={folder.id} folder={folder} level={0} />
                        ))}
                        {allFolders.filter(f => !f.parentId).length === 0 && (
                          <div className="flex flex-col items-center justify-center py-12 border-2 border-dashed border-neutral-800/50 rounded-3xl">
                            <FolderIcon className="w-8 h-8 text-neutral-700 mb-3" />
                            <p className="text-neutral-500 text-sm font-medium">No folders created yet.</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Notes Section (Current View) */}
                  {(notes.length > 0 || path.length === 3) && (
                    <div className={cn(path.length === 3 && "bg-neutral-900/30 p-8 rounded-[2rem] border border-white/5")}>
                      <div className="flex items-center justify-between mb-8">
                        <div>
                          <h3 className="text-xs font-bold text-text/30 uppercase tracking-widest mb-1">
                            {path.length === 3 ? 'Unit Content' : 'Notes'}
                          </h3>
                          <h2 className="text-2xl font-bold text-white">
                            {path.length > 0 ? path[path.length - 1].name : 'Root'}
                          </h2>
                        </div>
                        {path.length > 0 && (
                          <button
                            onClick={() => setIsCreating('note')}
                            className="flex items-center gap-2 py-3 px-6 rounded-2xl bg-accent text-black text-sm font-bold hover:bg-accent/90 transition-all shadow-lg shadow-accent/20"
                          >
                            <Plus className="w-4 h-4" /> New Note
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {notes.map((note) => (
                          <motion.div layout key={note.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="group relative">
                            <div onClick={() => setSelectedNote(note)} className="p-6 rounded-3xl bg-white/5 border border-white/5 flex items-start gap-4 cursor-pointer transition-all hover:bg-white/10 hover:border-white/10">
                              <div className="w-10 h-10 bg-accent/10 rounded-xl flex items-center justify-center shrink-0"><FileText className="w-5 h-5 text-accent" /></div>
                              <div className="flex-1 min-w-0">
                                <h4 className="text-sm font-medium text-white truncate">{note.title}</h4>
                                <p className="text-xs text-text/40 mt-1 line-clamp-1">
                                  {note.sections[0]?.content || 'Empty note'}
                                </p>
                              </div>
                            </div>
                            
                            {/* Action Buttons - 2X Bold Minimalist Icons */}
                            <div className="absolute top-4 right-4 flex items-center gap-1 opacity-40 group-hover:opacity-100 transition-all z-10">
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleRenameNote(note.id); }}
                                className="admin-action-btn bg-black/60 backdrop-blur-md border border-white/10 hover:text-amber-400"
                                title="Rename Note"
                              >
                                <Edit2 size={20} strokeWidth={4} />
                              </button>
                              <button 
                                onClick={(e) => { e.stopPropagation(); setMovingNote(note); }}
                                className="admin-action-btn bg-black/60 backdrop-blur-md border border-white/10 hover:text-blue-400"
                                title="Move Note"
                              >
                                <GripVertical size={20} strokeWidth={4} />
                              </button>
                                <button 
                                  onClick={(e) => { 
                                    e.stopPropagation(); 
                                    handleDeleteNote(note.id);
                                  }}
                                  className="admin-action-btn bg-black/60 backdrop-blur-md border border-white/10 hover:text-red-400"
                                  title="Delete Note"
                                >
                                  <Trash2 size={20} strokeWidth={4} />
                                </button>
                            </div>
                          </motion.div>
                        ))}
                        {notes.length === 0 && path.length === 3 && (
                          <div className="col-span-full flex flex-col items-center justify-center py-20 border-2 border-dashed border-white/5 rounded-[2rem]">
                            <FileText className="w-12 h-12 text-white/10 mb-4" />
                            <p className="text-text/40 font-medium">No notes in this unit yet.</p>
                            <button
                              onClick={() => setIsCreating('note')}
                              className="mt-4 text-accent text-sm font-bold hover:underline"
                            >
                              Create your first note
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {allFolders.length === 0 && notes.length === 0 && !isCreating && (
                    <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
                      <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center"><FolderIcon className="w-8 h-8 text-text/20" /></div>
                      <div>
                        <h3 className="text-lg font-medium text-white/80">Empty Space</h3>
                        <p className="text-text/40 text-sm max-w-[240px] mx-auto">Start by creating a folder or a note.</p>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                selectedNote && (
                  <NoteEditor 
                    key={selectedNote.id}
                    note={selectedNote} 
                    isEditing={isEditingNote} 
                    setIsEditing={setIsEditingNote} 
                    onSave={handleSaveNote}
                    onPaste={handlePaste}
                    onExportVault={handleExportVault}
                    isUploading={isUploading}
                    syncStatus={syncStatus}
                    setConfirmModal={setConfirmModal}
                    setPromptModal={setPromptModal}
                  />
                )
              )}
            </main>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Move Folder Modal */}
      <AnimatePresence>
        {movingFolder && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setMovingFolder(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[80]"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }} 
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-[#131314] border border-white/10 z-[90] p-8 rounded-3xl shadow-2xl"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-white">Move Folder</h3>
                <button onClick={() => setMovingFolder(null)}><X className="w-5 h-5" /></button>
              </div>
              <p className="text-sm text-text/40 mb-6">Select a new parent for <span className="text-accent">"{movingFolder.name}"</span></p>
              
              <div className="max-h-[300px] overflow-y-auto space-y-2 no-scrollbar mb-8">
                <button 
                  onClick={() => handleMoveFolder(movingFolder.id, null)}
                  className="w-full text-left p-3 rounded-xl bg-white/5 border border-transparent hover:border-accent/30 hover:bg-accent/5 transition-all text-sm font-medium"
                >
                  Root (Level 1)
                </button>
                {allFolders.filter(f => f.id !== movingFolder.id && f.level < 3).map(folder => (
                  <button 
                    key={folder.id}
                    onClick={() => handleMoveFolder(movingFolder.id, folder.id)}
                    className="w-full text-left p-3 rounded-xl bg-white/5 border border-transparent hover:border-accent/30 hover:bg-accent/5 transition-all text-sm font-medium flex items-center gap-2"
                  >
                    <FolderIcon className="w-4 h-4 text-accent/60" />
                    {folder.name}
                  </button>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Move Note Modal */}
      <AnimatePresence>
        {movingNote && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setMovingNote(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[80]"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }} 
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-[#131314] border border-white/10 z-[90] p-8 rounded-3xl shadow-2xl"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-white">Move Note</h3>
                <button onClick={() => setMovingNote(null)}><X className="w-5 h-5" /></button>
              </div>
              <p className="text-sm text-text/40 mb-6">Select a new parent for <span className="text-accent">"{movingNote.title}"</span></p>
              
              <div className="max-h-[300px] overflow-y-auto space-y-2 no-scrollbar mb-8">
                <button 
                  onClick={() => handleMoveNote(movingNote.id, null)}
                  className="w-full text-left p-3 rounded-xl bg-white/5 border border-transparent hover:border-accent/30 hover:bg-accent/5 transition-all text-sm font-medium"
                >
                  Root (Level 1)
                </button>
                {allFolders.map(folder => (
                  <button 
                    key={folder.id}
                    onClick={() => handleMoveNote(movingNote.id, folder.id)}
                    className="w-full text-left p-3 rounded-xl bg-white/5 border border-transparent hover:border-accent/30 hover:bg-accent/5 transition-all text-sm font-medium flex items-center gap-2"
                  >
                    <FolderIcon className="w-4 h-4 text-accent/60" />
                    {folder.name}
                  </button>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      {/* Modals */}
      <ConfirmModal 
        isOpen={!!confirmModal?.isOpen}
        title={confirmModal?.title || ""}
        message={confirmModal?.message || ""}
        confirmLabel={confirmModal?.confirmLabel}
        cancelLabel={confirmModal?.cancelLabel}
        variant={confirmModal?.variant}
        onConfirm={confirmModal?.onConfirm || (() => {})}
        onCancel={() => {
          if (confirmModal?.title === "Export Vault") {
            // Special case for export: Cancel means "Current Only"
            const note = selectedNote;
            if (note) {
              const vaultData = {
                title: note.title,
                sections: [note.sections[0]], // Simplified for now, ideally we'd know currentSectionIndex
                exportedAt: Date.now(),
                appVersion: '1.0'
              };
              const blob = new Blob([JSON.stringify(vaultData)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `${note.title.replace(/\s+/g, '_')}_Section.json`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            }
          }
          setConfirmModal(null);
        }}
      />
      <PromptModal 
        isOpen={!!promptModal?.isOpen}
        title={promptModal?.title || ""}
        defaultValue={promptModal?.defaultValue || ""}
        onConfirm={promptModal?.onConfirm || (() => {})}
        onCancel={() => setPromptModal(null)}
      />
    </div>
  );
}

interface NoteEditorProps {
  note: Note;
  isEditing: boolean;
  setIsEditing: (val: boolean) => void;
  onSave: (sections: NoteSection[]) => void;
  onPaste: (e: ClipboardEvent, currentContent: string, setContent: (val: string) => void) => void;
  onExportVault: (note: Note, currentSectionIndex: number) => void;
  isUploading: boolean;
  syncStatus: 'synced' | 'local' | 'syncing' | 'error';
  setConfirmModal: (val: { isOpen: boolean, title: string, message: string, onConfirm: () => void } | null) => void;
  setPromptModal: (val: { isOpen: boolean, title: string, defaultValue: string, onConfirm: (value: string) => void } | null) => void;
}

interface AppSettings {
  fontSize: number;
  zoom: number;
}

// Memoized Markdown Preview Component
const MarkdownPreview = React.memo(({ content, isEditing }: { content: string, isEditing: boolean }) => {
  const renderRef = useRef<HTMLDivElement>(null);
  const htmlContent = renderContent(content);

  useEffect(() => {
    if (isEditing) return; // Only run in read mode
    
    const container = renderRef.current || document.querySelector('.note-content-container') || document.body; 

    // 1. Render Math first so that .katex-display elements exist
    if (container && (window as any).renderMathInElement) {
      (window as any).renderMathInElement(container, {
        delimiters: [
          {left: "$$", right: "$$", display: true},
          {left: "\\[", right: "\\]", display: true},
          {left: "$", right: "$", display: false},
          {left: "\\(", right: "\\)", display: false},
          // Aggressive bare-environment support:
          {left: "\\begin{aligned}", right: "\\end{aligned}", display: true},
          {left: "\\begin{align}", right: "\\end{align}", display: true},
          {left: "\\begin{cases}", right: "\\end{cases}", display: true},
          {left: "\\begin{pmatrix}", right: "\\end{pmatrix}", display: true},
          {left: "\\begin{bmatrix}", right: "\\end{bmatrix}", display: true},
          {left: "\\begin{vmatrix}", right: "\\end{vmatrix}", display: true},
          {left: "\\begin{equation}", right: "\\end{equation}", display: true},
          {left: "\\begin{array}", right: "\\end{array}", display: true}
        ],
        throwOnError: false
      });
    }
    
    // 2. Run DOM Styler to apply alignments and remove markers
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const nodes: Text[] = [];
    let node;
    while (node = walker.nextNode()) nodes.push(node as Text);

    nodes.forEach(textNode => {
      const match = textNode.nodeValue?.match(/@@(left|center|right)-(small|medium|large)@@/);
      if (match && textNode.parentElement) {
        const align = match[1];
        const size = match[2];
        const parentPara = textNode.parentElement;

        // Apply alignment to the parent paragraph
        parentPara.style.textAlign = align === 'center' ? 'center' : align as any;

        // Find the target (Image or Math block) inside this paragraph
        const target = parentPara.querySelector('img') || parentPara.querySelector('.katex-display') as HTMLElement;
        if (target) {
          target.style.display = 'block'; // Force block level
          target.style.width = size === 'small' ? '30%' : size === 'medium' ? '60%' : '100%';
          target.style.maxWidth = '100%';
          target.style.height = 'auto';
          
          // Foolproof margin alignment
          if (align === 'center') {
              target.style.marginLeft = 'auto';
              target.style.marginRight = 'auto';
          } else if (align === 'right') {
              target.style.marginLeft = 'auto';
              target.style.marginRight = '0';
          } else if (align === 'left') {
              target.style.marginLeft = '0';
              target.style.marginRight = 'auto';
          }
        }

        // Completely erase the text marker from the screen
        textNode.nodeValue = textNode.nodeValue?.replace(match[0], '') || '';
      }
    });
  }, [htmlContent, isEditing]);

  return (
    <div 
      ref={renderRef}
      className="note-content-container"
      style={{ fontSize: 'inherit' }}
      dangerouslySetInnerHTML={{ __html: htmlContent || '<p class="text-text/20 italic">No content yet. Click edit to start writing.</p>' }}
    />
  );
});

// Note Editor Component
const NoteEditor: React.FC<NoteEditorProps> = ({ 
  note, isEditing, setIsEditing, onSave, onPaste, onExportVault, isUploading, syncStatus,
  setConfirmModal, setPromptModal 
}) => {
  const [sections, setSections] = useState<NoteSection[]>(note.sections);
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  
  const prevNoteIdRef = useRef(note.id);
  
  // Sync with note prop (crucial for imports)
  useEffect(() => {
    setSections(note.sections);
    // Only reset index if it's a DIFFERENT note (not just a save)
    if (note.id !== prevNoteIdRef.current) {
      setCurrentSectionIndex(0);
      prevNoteIdRef.current = note.id;
    }
  }, [note.id, note.sections]);
  
  // Performance Miracle: Local Content State (Text Buffer)
  const [textBuffer, setTextBuffer] = useState(note.sections[0].content);
  const [isShielded, setIsShielded] = useState(false);
  
  // Undo/Redo Stacks
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Magic Format State
  const [activeAlign, setActiveAlign] = useState<'left' | 'center' | 'right'>('left');
  const [activeSize, setActiveSize] = useState<'small' | 'medium' | 'large'>('large');

  // App Settings
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('aetheria_settings');
    return saved ? JSON.parse(saved) : { fontSize: 18, zoom: 100 };
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isUndoRedo = useRef(false);

  useEffect(() => {
    localStorage.setItem('aetheria_settings', JSON.stringify(settings));
  }, [settings]);

  // Sync textBuffer when section changes
  useEffect(() => {
    if (isUndoRedo.current) {
        isUndoRedo.current = false;
        return;
    }
    setTextBuffer(sections[currentSectionIndex].content);
    setHistoryStack([]);
    setRedoStack([]);
  }, [currentSectionIndex, sections]);

  // History Logic: Auto-push every 5 seconds of typing
  useEffect(() => {
    if (!isEditing) return;
    
    const timer = setInterval(() => {
      const lastHistory = historyStack[historyStack.length - 1] || sections[currentSectionIndex].content;
      if (textBuffer !== lastHistory) {
        setHistoryStack(prev => {
          const newStack = [...prev, textBuffer];
          return newStack.slice(-20);
        });
        setRedoStack([]);
      }
    }, 5000);
    
    return () => clearInterval(timer);
  }, [isEditing, textBuffer, historyStack, currentSectionIndex, sections]);

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    isUndoRedo.current = true;
    const current = textBuffer;
    const previous = historyStack[historyStack.length - 1];
    setRedoStack(prev => [current, ...prev].slice(0, 20));
    setHistoryStack(prev => prev.slice(0, -1));
    setTextBuffer(previous);
    setSections(prev => {
        const newSections = [...prev];
        newSections[currentSectionIndex].content = previous;
        return newSections;
    });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    isUndoRedo.current = true;
    const current = textBuffer;
    const next = redoStack[0];
    setHistoryStack(prev => [...prev, current].slice(-20));
    setRedoStack(prev => prev.slice(1));
    setTextBuffer(next);
    setSections(prev => {
        const newSections = [...prev];
        newSections[currentSectionIndex].content = next;
        return newSections;
    });
  };

  // Deep Linking: Update URL when note is opened
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('noteId', note.id);
    window.history.pushState({}, '', url.toString());
  }, [note.id]);

  // Scroll Position Retention
  useEffect(() => {
    const scrollKey = `aetheria_scroll_${note.id}`;
    const savedScroll = localStorage.getItem(scrollKey);
    
    let observer: ResizeObserver | null = null;
    
    if (savedScroll) {
      const targetScroll = parseInt(savedScroll, 10);
      window.scrollTo({ top: targetScroll, behavior: 'instant' });
      
      // Use ResizeObserver to re-apply scroll if math/images load and change page height
      observer = new ResizeObserver(() => {
        window.scrollTo({ top: targetScroll, behavior: 'instant' });
      });
      
      const container = document.querySelector('.note-content-container') || document.body;
      observer.observe(container);
      
      // Stop observing after 1 second to allow user to scroll freely
      setTimeout(() => {
        if (observer) observer.disconnect();
      }, 1000);
    }

    let scrollTimeout: any;
    const handleScroll = () => {
      if (scrollTimeout) clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        localStorage.setItem(scrollKey, window.scrollY.toString());
      }, 200); // Throttle to 200ms
    };

    window.addEventListener('scroll', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollTimeout) clearTimeout(scrollTimeout);
      if (observer) observer.disconnect();
    };
  }, [note.id]);

  useLayoutEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus(); // Focus lock only when entering edit mode
    }
  }, [isEditing]);

  useLayoutEffect(() => {
    if (isEditing && textareaRef.current) {
      const el = textareaRef.current;
      const windowScroll = window.scrollY;
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
      window.scrollTo(0, windowScroll);
    }
  }, [isEditing, textBuffer, currentSectionIndex]);

  const handleTextBufferChange = (val: string) => {
    setTextBuffer(val);
  };

  const handlePasteIntercept = (e: ClipboardEvent) => {
    setHistoryStack(prev => [...prev, textBuffer].slice(-20));
    setRedoStack([]);
    onPaste(e, textBuffer, handleTextBufferChange);
  };

  // FIX 1: OPTIMISTIC UI (Eliminating the Save Lag)
  const handleToggleEdit = (e: React.MouseEvent) => {
    e.preventDefault(); 
    e.stopPropagation();

    const savedScroll = window.scrollY;

    if (isEditing) {
      // We are clicking SAVE
      const newSections = [...sections];
      newSections[currentSectionIndex].content = textBuffer;
      setSections(newSections);
      setIsEditing(false);
      
      onSave(newSections);
    } else {
      // We are clicking EDIT
      setTextBuffer(sections[currentSectionIndex].content);
      setIsEditing(true);
    }

    setTimeout(() => {
      window.scrollTo({ top: savedScroll, behavior: 'instant' });
    }, 100);
  };

  const handleMagicFormat = (align?: 'left' | 'center' | 'right', size?: 'small' | 'medium' | 'large') => {
    if (!textareaRef.current) return;
    
    const newAlign = align || activeAlign;
    const newSize = size || activeSize;
    if (align) setActiveAlign(align);
    if (size) setActiveSize(size);

    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const text = textBuffer;
    
    // Find current line
    const lines = text.split('\n');
    let currentPos = 0;
    for (let i = 0; i < lines.length; i++) {
      const lineEnd = currentPos + lines[i].length;
      if (start >= currentPos && start <= lineEnd) {
        // Found the line.
        const line = lines[i];
        const marker = ` @@${newAlign}-${newSize}@@`;
        
        // Remove existing marker if any
        const cleanedLine = line.replace(/\s*@@(left|center|right)-(small|medium|large)@@/g, '');
        const newLine = cleanedLine + marker;
        
        const newContent = text.substring(0, currentPos) + newLine + text.substring(lineEnd);
        
        const savedScroll = window.scrollY;
        
        handleTextBufferChange(newContent);
        
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.setSelectionRange(start, start);
          }
          window.scrollTo({ top: savedScroll, behavior: 'instant' });
        }, 0);
        return;
      }
      currentPos = lineEnd + 1; // +1 for \n
    }
  };

  const handleAddSection = () => {
    const newSection: NoteSection = {
      id: crypto.randomUUID(),
      title: 'New Section',
      content: ''
    };
    const newSections = [...sections, newSection];
    setSections(newSections);
    setCurrentSectionIndex(newSections.length - 1);
    onSave(newSections);
  };

  const handleRenameSection = (index: number) => {
    setPromptModal({
      isOpen: true,
      title: "Rename Section",
      defaultValue: sections[index].title,
      onConfirm: (newTitle) => {
        if (newTitle) {
          const newSections = [...sections];
          newSections[index].title = newTitle;
          setSections(newSections);
          onSave(newSections);
        }
        setPromptModal(null);
      },
      onCancel: () => setPromptModal(null)
    } as any);
  };

  const handleDeleteSection = (index: number) => {
    if (sections.length === 1) {
      alert('Cannot delete the only section.');
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: "Delete Section",
      message: "Are you sure you want to delete this section? This action cannot be undone.",
      onConfirm: () => {
        const newSections = sections.filter((_, i) => i !== index);
        setSections(newSections);
        const nextIndex = Math.max(0, index - 1);
        setCurrentSectionIndex(nextIndex);
        onSave(newSections);
        setConfirmModal(null);
      },
      onCancel: () => setConfirmModal(null)
    } as any);
  };

  const moveSection = (index: number, direction: 'up' | 'down') => {
    // Logic removed as per user request
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const handleExportVault = () => {
    onExportVault({ ...note, sections }, currentSectionIndex);
  };

  const getDatabaseUsage = () => {
    const contentString = JSON.stringify(sections);
    const sizeInBytes = new TextEncoder().encode(contentString).length;
    return sizeInBytes;
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const currentSection = sections[currentSectionIndex];

  return (
    <motion.div 
      initial={{ opacity: 0 }} 
      animate={{ opacity: 1 }} 
      className="max-w-4xl mx-auto w-full pb-40"
      style={{ zoom: settings.zoom / 100 }}
    >
      <div className="flex items-center justify-between mb-8">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white">{note.title}</h1>
            {syncStatus === 'synced' && <Cloud className="w-4 h-4 text-accent" title="Synced to Cloud" />}
            {syncStatus === 'local' && <CloudOff className="w-4 h-4 text-text/30" title="Local Only (Too Heavy)" />}
            {syncStatus === 'syncing' && <Loader2 className="w-4 h-4 text-accent animate-spin" title="Syncing..." />}
            {syncStatus === 'error' && <CloudOff className="w-4 h-4 text-red-400" title="Sync Error" />}
          </div>
          <p className="text-accent text-sm font-medium mt-1">{currentSection.title}</p>
        </div>
        {!isEditing && (
          <button 
            onClick={handleExportVault}
            className="p-3 rounded-full bg-white/5 border border-white/10 text-text/60 hover:text-accent hover:bg-white/10 transition-all"
            title="Export Vault (.json)"
          >
            <FileJson className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="relative" style={{ fontSize: `${settings.fontSize}px` }}>
        {isUploading && (
          <div className="absolute top-4 right-4 z-10 flex items-center gap-2 bg-black/80 backdrop-blur-md py-2 px-4 rounded-full border border-white/10 text-xs font-medium">
            <Loader2 className="w-3 h-3 animate-spin text-accent" />
            Uploading image...
          </div>
        )}

        {isEditing ? (
          <div className="space-y-4">
            {/* Magic Format Toolbar - Sticky Glassmorphic */}
            <div className="sticky-editor-toolbar -mx-4 px-4 flex justify-between">
              <div className="flex items-center">
                <div className="flex items-center gap-1 border-r border-white/10 pr-2">
                  <button 
                    onClick={handleUndo}
                    disabled={historyStack.length === 0}
                    className="p-2 rounded-lg transition-colors hover:bg-white/10 disabled:opacity-20"
                    title="Undo"
                  >
                    <Undo size={20} strokeWidth={2.5} />
                  </button>
                  <button 
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    className="p-2 rounded-lg transition-colors hover:bg-white/10 disabled:opacity-20"
                    title="Redo"
                  >
                    <Redo size={20} strokeWidth={2.5} />
                  </button>
                </div>
                <div className="flex items-center gap-1 border-r border-white/10 px-2">
                  <button 
                    onClick={() => handleMagicFormat(undefined, 'small')} 
                    className={cn("w-10 h-10 flex items-center justify-center text-xs font-bold rounded-lg transition-colors", activeSize === 'small' ? "bg-accent text-black" : "hover:bg-white/10")}
                    title="Small Text"
                  >
                    S
                  </button>
                  <button 
                    onClick={() => handleMagicFormat(undefined, 'medium')} 
                    className={cn("w-10 h-10 flex items-center justify-center text-xs font-bold rounded-lg transition-colors", activeSize === 'medium' ? "bg-accent text-black" : "hover:bg-white/10")}
                    title="Medium Text"
                  >
                    M
                  </button>
                  <button 
                    onClick={() => handleMagicFormat(undefined, 'large')} 
                    className={cn("w-10 h-10 flex items-center justify-center text-xs font-bold rounded-lg transition-colors", activeSize === 'large' ? "bg-accent text-black" : "hover:bg-white/10")}
                    title="Large Text"
                  >
                    L
                  </button>
                </div>
                <div className="flex items-center gap-1 pl-2">
                  <button 
                    onClick={() => handleMagicFormat('left')} 
                    className={cn("p-2 rounded-lg transition-colors", activeAlign === 'left' ? "bg-accent text-black" : "hover:bg-white/10")} 
                    title="Align Left"
                  >
                    <AlignLeft size={20} strokeWidth={2.5} />
                  </button>
                  <button 
                    onClick={() => handleMagicFormat('center')} 
                    className={cn("p-2 rounded-lg transition-colors", activeAlign === 'center' ? "bg-accent text-black" : "hover:bg-white/10")} 
                    title="Align Center"
                  >
                    <AlignCenter size={20} strokeWidth={2.5} />
                  </button>
                  <button 
                    onClick={() => handleMagicFormat('right')} 
                    className={cn("p-2 rounded-lg transition-colors", activeAlign === 'right' ? "bg-accent text-black" : "hover:bg-white/10")} 
                    title="Align Right"
                  >
                    <AlignRight size={20} strokeWidth={2.5} />
                  </button>
                </div>
              </div>
              <button 
                onClick={handleToggleEdit}
                className="flex items-center gap-2 px-4 py-2 bg-accent text-black rounded-full font-bold text-sm hover:bg-accent/90 transition-colors"
                title="Save Note"
              >
                <Save size={16} strokeWidth={2.5} /> Save
              </button>
            </div>
            
            <textarea
              ref={textareaRef}
              value={textBuffer}
              onChange={(e) => setTextBuffer(e.target.value)}
              onPaste={handlePasteIntercept}
              placeholder="Start typing your note... (Markdown and Math supported)"
              className="textarea-edit-mode"
              style={{ fontSize: 'inherit' }}
            />
          </div>
        ) : (
          <MarkdownPreview content={currentSection.content} isEditing={isEditing} />
        )}
      </div>

      {/* Section Navigation */}
      {!isEditing && (
        <div className="flex items-center justify-between mt-12 pt-8 border-t border-white/5">
          {currentSectionIndex > 0 ? (
            <button 
              onClick={() => setCurrentSectionIndex(currentSectionIndex - 1)}
              className="flex items-center gap-2 text-sm text-text/40 hover:text-accent transition-colors"
            >
              <ChevronLeft className="w-4 h-4" /> {sections[currentSectionIndex - 1].title}
            </button>
          ) : <div />}
          
          {currentSectionIndex < sections.length - 1 ? (
            <button 
              onClick={() => setCurrentSectionIndex(currentSectionIndex + 1)}
              className="flex items-center gap-2 text-sm text-text/40 hover:text-accent transition-colors"
            >
              {sections[currentSectionIndex + 1].title} <ChevronRight className="w-4 h-4" />
            </button>
          ) : <div />}
        </div>
      )}

      {/* Floating Pill Bottom Navigation - Gemini Style */}
      <div className="bottom-nav-pill">
        {/* Left: Grid/Hamburger Icon */}
        <button 
          onClick={() => setSidebarOpen(true)}
          title="Open Sections"
        >
          <Menu className="w-6 h-6" />
        </button>

        {/* Center: Prev/Next (Read Mode Only) */}
        <div className="flex items-center gap-6 flex-1 justify-center">
          {!isEditing && (
            <>
              <button 
                onClick={() => setCurrentSectionIndex(prev => Math.max(0, prev - 1))}
                disabled={currentSectionIndex === 0}
                className="disabled:opacity-20"
                title="Previous Section"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button 
                onClick={() => setCurrentSectionIndex(prev => Math.min(sections.length - 1, prev + 1))}
                disabled={currentSectionIndex === sections.length - 1}
                className="disabled:opacity-20"
                title="Next Section"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}
        </div>

        {/* Right: Edit/Save Icon + Gear Icon */}
        <div className="flex items-center gap-2">
          <button 
            onClick={handleToggleEdit}
            className={cn(isEditing && "active-glow")}
            title={isEditing ? "Save Note" : "Edit Note"}
          >
            {isEditing ? <Check className="w-6 h-6" strokeWidth={3} /> : <Edit2 className="w-6 h-6" />}
          </button>
          <button 
            onClick={() => setSettingsOpen(true)}
            title="Settings"
          >
            <SettingsIcon className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Sections Sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
            />
            <motion.div 
              initial={{ x: '-100%' }} 
              animate={{ x: 0 }} 
              exit={{ x: '-100%' }} 
              className="fixed left-0 top-0 bottom-0 w-full max-w-xs bg-[#131314] backdrop-blur-[15px] border-r border-white/10 z-[70] p-6 flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-lg font-bold text-white">Sections</h3>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={handleAddSection}
                    className="p-2 hover:text-accent transition-colors rounded-lg hover:bg-white/5"
                    title="Add New Section"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                  <button onClick={() => setSidebarOpen(false)} className="p-2 hover:bg-white/5 rounded-lg"><X className="w-5 h-5" /></button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 no-scrollbar">
                {sections.map((section, idx) => (
                  <div 
                    key={section.id} 
                    className={cn(
                      "group p-3 rounded-xl border transition-all flex items-center justify-between gap-2",
                      currentSectionIndex === idx ? "bg-accent/10 border-accent/30 text-accent" : "bg-white/5 border-transparent text-text/60 hover:bg-white/10"
                    )}
                  >
                    <button 
                      onClick={() => { setCurrentSectionIndex(idx); setSidebarOpen(false); }}
                      className="flex-1 text-left text-sm font-medium truncate"
                    >
                      {idx + 1}. {section.title}
                    </button>
                    <div className="flex items-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={() => handleRenameSection(idx)} 
                        className="admin-action-btn hover:text-amber-400"
                        title="Rename Section"
                      >
                        <Edit2 size={20} strokeWidth={4} />
                      </button>
                      <button 
                        onClick={() => handleDeleteSection(idx)} 
                        className="admin-action-btn hover:text-red-400"
                        title="Delete Section"
                      >
                        <Trash2 size={20} strokeWidth={4} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <button 
                onClick={handleAddSection}
                className="mt-6 w-full py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-white/10 transition-all"
              >
                <Plus className="w-4 h-4" /> Add Section
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {settingsOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setSettingsOpen(false)}
              className="fixed inset-0 z-[99999] flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }} 
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-sm bg-[#131314] backdrop-blur-[15px] border border-white/10 z-[100000] p-8 rounded-3xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-xl font-bold text-white">Preferences</h3>
                <button onClick={() => setSettingsOpen(false)}><X className="w-5 h-5" /></button>
              </div>

              <div className="space-y-8">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm text-text/60">
                      <Type className="w-4 h-4" /> Font Size
                    </div>
                    <span className="text-accent font-bold">{settings.fontSize}px</span>
                  </div>
                  <input 
                    type="range" min="12" max="32" step="1" 
                    value={settings.fontSize} 
                    onChange={(e) => setSettings({ ...settings, fontSize: parseInt(e.target.value) })}
                    className="w-full accent-accent"
                  />
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm text-text/60">
                      <Maximize className="w-4 h-4" /> Zoom Level
                    </div>
                    <span className="text-accent font-bold">{settings.zoom}%</span>
                  </div>
                  <input 
                    type="range" min="50" max="150" step="5" 
                    value={settings.zoom} 
                    onChange={(e) => setSettings({ ...settings, zoom: parseInt(e.target.value) })}
                    className="w-full accent-accent"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-text/30 uppercase tracking-widest">
                    <span>Database Usage</span>
                    <span className={cn(
                      "normal-case tracking-normal",
                      getDatabaseUsage() > 1024 * 1024 ? "text-red-400" : "text-accent"
                    )}>
                      {formatSize(getDatabaseUsage())} / 1MB
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                    <div 
                      className={cn(
                        "h-full transition-all duration-500",
                        getDatabaseUsage() > 1024 * 1024 ? "bg-red-400" : "bg-accent"
                      )}
                      style={{ width: `${Math.min(100, (getDatabaseUsage() / (1024 * 1024)) * 100)}%` }}
                    />
                  </div>
                </div>

                <button 
                  onClick={toggleFullscreen}
                  className="w-full py-4 rounded-2xl bg-white/5 border border-white/10 text-white font-bold flex items-center justify-center gap-3 hover:bg-white/10 transition-all"
                >
                  <Maximize className="w-5 h-5" /> Toggle Fullscreen
                </button>

                <button 
                  onClick={handleExportVault}
                  className="w-full py-4 rounded-2xl bg-accent text-black font-bold flex items-center justify-center gap-3 hover:bg-accent/90 transition-all"
                >
                  <FileJson className="w-5 h-5" /> Vault Export (.json)
                </button>

                <div className="text-center">
                  <p className="text-xs text-text/40">Add to Home Screen for Native Fullscreen.</p>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

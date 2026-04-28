import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Plus, Pencil, Trash2, X, Save, FileText, Loader2, DatabaseZap, Search, Tag, History, Check } from "lucide-react";
import { cn } from "./lib/utils";
import { RichTextEditor } from "./components/RichTextEditor";

// Types
interface NoteVersion {
  versionId: string;
  title: string;
  content: string;
  tags: string[];
  updatedAt: string;
}

interface Note {
  _id: string;
  title: string;
  content: string;
  tags: string[];
  updatedAt: string;
  createdAt: string;
  versions?: NoteVersion[];
}

const stripHtml = (html?: string) => {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || "";
};

export default function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Note Form State
  const [isEditing, setIsEditing] = useState(false);
  const [currentNoteId, setCurrentNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [currentNoteVersions, setCurrentNoteVersions] = useState<NoteVersion[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"saving" | "saved" | "error" | "unsaved" | null>(null);
  const lastSavedStateRef = useRef({ title: "", content: "", tags: [] as string[] });

  // Search & Sort State
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"updatedDesc" | "updatedAsc" | "titleAsc" | "titleDesc">("updatedDesc");

  const filteredAndSortedNotes = useMemo(() => {
    let result = [...notes];

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(n =>
        n.title.toLowerCase().includes(query) ||
        stripHtml(n.content).toLowerCase().includes(query) ||
        (n.tags && n.tags.some(tag => tag.toLowerCase().includes(query)))
      );
    }

    result.sort((a, b) => {
      if (sortBy === "updatedDesc") {
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      } else if (sortBy === "updatedAsc") {
        return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      } else if (sortBy === "titleAsc") {
        return a.title.localeCompare(b.title);
      } else if (sortBy === "titleDesc") {
        return b.title.localeCompare(a.title);
      }
      return 0;
    });

    return result;
  }, [notes, searchQuery, sortBy]);

  // Fetch Notes
  const fetchNotes = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/notes");
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch notes");
      }
      
      setNotes(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotes();
  }, []);

  // Handlers
  const handleOpenForm = (note?: Note) => {
    if (note) {
      setCurrentNoteId(note._id);
      setTitle(note.title);
      setContent(note.content);
      setTags(note.tags || []);
      setCurrentNoteVersions(note.versions || []);
      
      lastSavedStateRef.current = {
        title: note.title,
        content: note.content,
        tags: note.tags || []
      };

      setIsEditing(true);
    } else {
      setCurrentNoteId(null);
      setTitle("");
      setContent("");
      setTags([]);
      setCurrentNoteVersions([]);
      
      lastSavedStateRef.current = { title: "", content: "", tags: [] };
      
      setIsEditing(true);
    }
    setTagInput("");
    setShowVersions(false);
    setAutoSaveStatus(null);
  };

  const handleCloseForm = () => {
    setIsEditing(false);
    setCurrentNoteId(null);
    setTitle("");
    setContent("");
    setTags([]);
    setTagInput("");
    setCurrentNoteVersions([]);
    setShowVersions(false);
  };

  const handleRestoreVersion = (version: NoteVersion) => {
    setTitle(version.title);
    setContent(version.content);
    setTags(version.tags || []);
    setShowVersions(false);
  };

  const handleAddTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const newTag = tagInput.trim();
      if (newTag && !tags.includes(newTag)) {
        setTags([...tags, newTag]);
      }
      setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter(tag => tag !== tagToRemove));
  };

  const performSave = useCallback(async (isAutoSave: boolean = false) => {
    if (!stripHtml(content).trim()) return;

    let finalTitle = title.trim();
    if (!finalTitle) {
      finalTitle = stripHtml(content).trim().substring(0, 30) || "Untitled Note";
    }

    try {
      if (isAutoSave) {
        setAutoSaveStatus("saving");
      } else {
        setIsSaving(true);
      }
      
      const isCreate = !currentNoteId;
      const url = isCreate ? "/api/notes" : `/api/notes/${currentNoteId}`;
      const method = isCreate ? "POST" : "PUT";
      
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: finalTitle, content, tags }),
      });
      
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to save note");
      }

      if (isCreate) {
        setCurrentNoteId(data._id);
        setNotes((prevNotes) => [data, ...prevNotes]); // Add immediately to local state so next auto-save will update it
      }

      setCurrentNoteVersions(data.versions || []);
      lastSavedStateRef.current = { title: finalTitle, content, tags: [...tags] };

      if (isAutoSave) {
        setAutoSaveStatus("saved");
        setTimeout(() => setAutoSaveStatus(null), 2000);
      } else {
        await fetchNotes(); // Refresh list to get fresh timestamps
        handleCloseForm();
      }
    } catch (err: any) {
      if (isAutoSave) {
        setAutoSaveStatus("error");
      } else {
        alert("Error saving note: " + err.message);
      }
    } finally {
      if (!isAutoSave) setIsSaving(false);
    }
  }, [title, content, tags, currentNoteId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSave(false);
  };

  useEffect(() => {
    if (!isEditing || !stripHtml(content).trim()) {
      setAutoSaveStatus(null);
      return;
    }
    
    // Check if there are actual changes
    const isChanged = 
      title !== lastSavedStateRef.current.title ||
      content !== lastSavedStateRef.current.content ||
      JSON.stringify(tags) !== JSON.stringify(lastSavedStateRef.current.tags);

    if (!isChanged) {
      return;
    }

    setAutoSaveStatus("unsaved");

    const timer = setTimeout(() => {
      performSave(true);
    }, 5000);

    return () => clearTimeout(timer);
  }, [title, content, tags, isEditing, performSave]);


  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this note?")) return;

    try {
      setNotes((prevNotes) => prevNotes.filter((n) => n._id !== id));
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete note");
      }
    } catch (err: any) {
      alert("Error deleting note: " + err.message);
      fetchNotes(); // Restore from server
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans selection:bg-neutral-200">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b border-neutral-200 py-3">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center justify-between w-full sm:w-auto">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-neutral-900 rounded-lg flex items-center justify-center">
                <FileText className="w-4 h-4 text-white" />
              </div>
              <h1 className="font-semibold text-lg tracking-tight">Notes</h1>
            </div>
            
            {/* Mobile-only "New Note" */}
            <button
              onClick={() => handleOpenForm()}
              className={cn(
                "sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full",
                "bg-neutral-900 text-white font-medium text-sm active:scale-95 transition-transform"
              )}
            >
              <Plus className="w-4 h-4" />
              <span>New</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 hide-scrollbar">
            {/* Search */}
            <div className="relative flex-1 sm:flex-none sm:w-56 lg:w-64">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 hover:bg-neutral-100 bg-neutral-100/50 border border-neutral-200 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:bg-white transition-colors"
              />
            </div>

            {/* Sort */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="appearance-none bg-neutral-100 border border-transparent hover:bg-neutral-200 px-4 py-2 pr-8 rounded-full text-sm font-medium focus:outline-none focus:ring-2 focus:ring-neutral-900/10 cursor-pointer transition-colors"
              style={{ backgroundImage: `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>')`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center', backgroundSize: '16px' }}
            >
              <option value="updatedDesc">Newest</option>
              <option value="updatedAsc">Oldest</option>
              <option value="titleAsc">A-Z</option>
              <option value="titleDesc">Z-A</option>
            </select>

            {/* Desktop-only Add Button */}
            <button
              onClick={() => handleOpenForm()}
              className={cn(
                "hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full shrink-0",
                "bg-neutral-900 text-white font-medium text-sm transition-transform active:scale-95",
                "hover:bg-neutral-800"
              )}
            >
              <Plus className="w-4 h-4" />
              <span>New Note</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 p-6 rounded-2xl flex flex-col items-center text-center">
            <DatabaseZap className="w-8 h-8 mb-3 text-red-500" />
            <h3 className="font-semibold text-lg mb-1">Database Connection Issue</h3>
            <p className="text-sm opacity-90 max-w-sm mb-4">{error}</p>
            <button 
              onClick={fetchNotes} 
              className="bg-white px-4 py-2 rounded-lg text-sm font-medium border border-red-200 shadow-sm hover:bg-neutral-50"
            >
              Try Again
            </button>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-neutral-400">
            <Loader2 className="w-8 h-8 animate-spin mb-3" />
            <p className="text-sm font-medium">Loading notes...</p>
          </div>
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-neutral-400 border-2 border-dashed border-neutral-200 rounded-3xl bg-neutral-50/50">
            <FileText className="w-12 h-12 mb-4 opacity-50" />
            <h3 className="font-medium text-neutral-900 mb-1">No notes yet</h3>
            <p className="text-sm mb-6 max-w-xs text-center">Create your first note to get started.</p>
            <button
              onClick={() => handleOpenForm()}
              className="bg-white border border-neutral-200 text-neutral-900 px-5 py-2 rounded-full font-medium text-sm shadow-sm hover:bg-neutral-50 active:scale-95 transition-transform"
            >
              Create Note
            </button>
          </div>
        ) : filteredAndSortedNotes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-neutral-400 border-2 border-dashed border-neutral-200 rounded-3xl bg-neutral-50/50">
            <Search className="w-12 h-12 mb-4 opacity-30" />
            <h3 className="font-medium text-neutral-900 mb-1">No matching notes found</h3>
            <p className="text-sm max-w-xs text-center">
              Try adjusting your search query "{searchQuery}".
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <AnimatePresence mode="popLayout">
              {filteredAndSortedNotes.map((note) => (
                <motion.div
                  key={note._id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  onClick={() => handleOpenForm(note)}
                  className="group relative bg-white p-5 rounded-[20px] border border-neutral-200 cursor-pointer shadow-sm hover:shadow-md transition-shadow flex flex-col min-h-[160px]"
                >
                  <h3 className="font-semibold text-lg text-neutral-900 mb-2 truncate pr-8">
                    {note.title}
                  </h3>
                  <p className="text-neutral-500 text-sm leading-relaxed line-clamp-3 mb-3 flex-1 break-words">
                    {stripHtml(note.content)}
                  </p>
                  
                  {note.tags && note.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {note.tags.map(tag => (
                        <span key={tag} className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-neutral-100 text-neutral-600">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-between items-end mt-auto text-xs font-medium text-neutral-400">
                    <span>
                      {new Date(note.updatedAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric"
                      })}
                    </span>
                    
                    <button
                      type="button"
                      onClick={(e) => handleDelete(note._id, e)}
                      className="opacity-0 group-hover:opacity-100 p-2 -mr-2 -mb-2 hover:bg-red-50 hover:text-red-600 rounded-full transition-colors relative z-10"
                      title="Delete note"
                    >
                      <Trash2 className="w-4 h-4 pointer-events-none" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </main>

      {/* Note Form Modal Overlay */}
      <AnimatePresence>
        {isEditing && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseForm}
              className="fixed inset-0 bg-neutral-900/20 backdrop-blur-sm z-40"
            />
            
            {/* Modal Dialog */}
            <div className="fixed inset-0 flex items-end sm:items-center justify-center sm:p-4 z-50 pointer-events-none">
              <motion.div
                initial={{ opacity: 0, y: "100%", scale: 1 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: "100%", scale: 1 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="w-full h-[100dvh] sm:h-auto sm:max-h-[90dvh] max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-xl pointer-events-auto overflow-hidden flex flex-col"
              >
                {showVersions ? (
                  <div className="flex flex-col h-full">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 shrink-0">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowVersions(false)}
                          className="p-1 -ml-1 text-neutral-500 hover:text-neutral-900 transition-colors"
                        >
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                          </svg>
                        </button>
                        <h2 className="font-semibold text-lg text-neutral-900">Version History</h2>
                      </div>
                      <button
                        type="button"
                        onClick={handleCloseForm}
                        className="p-2 -mr-2 rounded-full hover:bg-neutral-100 text-neutral-500 transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                    
                    <div className="p-6 flex-1 overflow-y-auto space-y-4">
                      {currentNoteVersions.length > 0 ? (
                        [...currentNoteVersions].reverse().map((version, idx) => (
                          <div key={version.versionId} className="p-4 rounded-xl border border-neutral-200 bg-neutral-50 flex flex-col gap-2 relative">
                            <div className="flex items-start justify-between">
                              <span className="text-xs font-medium text-neutral-500 bg-white px-2 py-1 rounded-md shadow-sm border border-neutral-100">
                                {new Date(version.updatedAt).toLocaleString("en-US", {
                                  month: "short", day: "numeric", hour: "numeric", minute: "numeric"
                                })}
                              </span>
                              <button
                                onClick={() => handleRestoreVersion(version)}
                                className="text-sm font-medium text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-md transition-colors"
                              >
                                Restore
                              </button>
                            </div>
                            <div>
                              <h4 className="font-semibold text-neutral-800 text-sm">{version.title}</h4>
                              <p className="text-neutral-500 text-xs line-clamp-2 mt-1">{stripHtml(version.content)}</p>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center text-neutral-400 py-10 text-sm">No versions found.</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSave} className="flex flex-col h-full">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 shrink-0">
                      <div className="flex items-center gap-3">
                        <h2 className="font-semibold text-lg">
                          {currentNoteId ? "Edit Note" : "New Note"}
                        </h2>
                        {currentNoteId && currentNoteVersions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowVersions(true)}
                            className="bg-neutral-100 hover:bg-neutral-200 text-neutral-600 text-xs font-medium px-2.5 py-1 rounded-full flex items-center gap-1.5 transition-colors"
                          >
                            <History className="w-3.5 h-3.5" />
                            {currentNoteVersions.length} {currentNoteVersions.length === 1 ? 'version' : 'versions'}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleCloseForm}
                        className="p-2 -mr-2 rounded-full hover:bg-neutral-100 text-neutral-500 transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                    
                    <div className="p-6 flex-1 overflow-y-auto">
                      <input
                        type="text"
                        placeholder="Note Title"
                        autoFocus
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full text-2xl font-semibold text-neutral-900 bg-transparent border-none placeholder:text-neutral-300 focus:outline-none mb-4"
                      />
                      
                      <div className="mb-6">
                        <RichTextEditor content={content} onChange={setContent} />
                      </div>

                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-2">
                          {tags.map(tag => (
                            <span key={tag} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-neutral-100 text-neutral-700">
                              {tag}
                              <button
                                type="button"
                                onClick={() => handleRemoveTag(tag)}
                                className="text-neutral-400 hover:text-neutral-900"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="relative">
                          <Tag className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                          <input
                            type="text"
                            placeholder="Add tags... (press Enter or comma)"
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={handleAddTag}
                            className="w-full pl-9 pr-4 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:bg-white transition-colors"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="px-6 py-4 border-t border-neutral-100 flex items-center justify-between bg-neutral-50/50 shrink-0">
                      <div className="flex items-center text-xs font-medium">
                        {autoSaveStatus === "saving" && (
                          <span className="text-neutral-500 flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin" /> Saving...</span>
                        )}
                        {autoSaveStatus === "saved" && (
                          <span className="text-emerald-600 flex items-center gap-1.5"><Check className="w-3 h-3" /> Saved</span>
                        )}
                        {autoSaveStatus === "error" && (
                          <span className="text-red-500 flex items-center gap-1.5">Error saving</span>
                        )}
                        {autoSaveStatus === "unsaved" && (
                          <span className="text-neutral-400">Unsaved changes</span>
                        )}
                      </div>
                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={handleCloseForm}
                          className="px-5 py-2.5 rounded-full text-sm font-medium text-neutral-600 hover:bg-neutral-200/50 transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!stripHtml(content).trim() || isSaving || autoSaveStatus === "saving"}
                          className="px-5 py-2.5 rounded-full text-sm font-medium bg-neutral-900 text-white hover:bg-neutral-800 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-neutral-900 flex items-center gap-2 transition-colors active:scale-95"
                        >
                          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                          <span>{currentNoteId ? "Save Changes" : "Create Note"}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}


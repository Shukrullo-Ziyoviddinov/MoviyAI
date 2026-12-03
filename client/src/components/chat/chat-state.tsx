"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ChatMediaItem, ChatMessage } from "@/types/chat";
import { createChatSession } from '@/stores/chat-session';
import { webChatStorage } from '@/stores/web-chat-storage';
import type { ChatSummary } from '@/api/chat';
import type {ChatStage,ChatFailureCode} from '@/types/chat-progress';
import { useAuth } from '@/components/auth/auth-state';

type ChatContextValue = {
  initialized: boolean;
  stop:()=>Promise<void>;
  stopping:boolean;
  paused:boolean;
  needsAttachment:boolean;
  progressStage:ChatStage|null;
  failureCode:ChatFailureCode|null;
  refreshMedia: () => Promise<void>;
  pinningId: string | null;
  pinError: string | null;
  setPinned: (id: string, pinned: boolean) => Promise<boolean>;
  deletingId: string | null;
  deleteError: string | null;
  deleteConversation: (id: string) => Promise<boolean>;
  deleteAllConversations: () => Promise<boolean>;
  deleteUserUploads: () => Promise<boolean>;
  streamingText: string;
  conversations: ChatSummary[];
  activeId: string | null;
  loading: boolean;
  listLoading: boolean;
  openChat: (id: string) => Promise<boolean>;
  newChat: () => void;
  sending: boolean;
  error: string | null;
  retry: () => void;
  recheck:(requestId:string,text?:string)=>boolean;
  messages: ChatMessage[];
  selectedMedia: ChatMediaItem[];
  picking: boolean;
  viewer: ChatMediaItem | null;
  pick: (type: "image" | "video") => void;
  removeMedia: (id: string) => void;
  send: (text: string) => boolean;
  openViewer: (item: ChatMediaItem) => void;
  closeViewer: () => void;
};

const ChatContext = createContext<ChatContextValue | null>(null);

function measureFile(type: "image" | "video", uri: string) {
  return new Promise<{ width: number; height: number;durationSeconds?:number }>((resolve) => {
    if (type === "image") {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => resolve({ width: 0, height: 0 });
      image.src = uri;
      return;
    }
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => resolve({ width: video.videoWidth, height: video.videoHeight,durationSeconds:video.duration });
    video.onerror = () => resolve({ width: 0, height: 0 });
    video.src = uri;
  });
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { profile, ready } = useAuth();
  const [session] = useState(() => createChatSession(webChatStorage));
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const { messages, sending, loading, error, conversations, activeId, streamingText, deletingId, deleteError, pinningId, pinError, listLoading,progressStage,failureCode } = snapshot;
  const { stop,refreshMedia, retry, openChat, newChat, deleteConversation, deleteAllConversations, deleteUserUploads, setPinned } = session.actions;
  const owner = ready ? profile?.id ?? null : null;
  const [initializedOwner, setInitializedOwner] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void session.actions.initialize(owner).then(() => { if (alive) setInitializedOwner(owner); });
    return () => { alive = false; };
  }, [session, owner]);
  useEffect(() => {
    const onReturn = (event: PageTransitionEvent) => {
      if (!event.persisted || !owner) return;
      // A browser back/forward cache return is a new visit, even after a reload.
      try { window.sessionStorage.removeItem(`moviy.activeChat.${owner}`); } catch { /* Storage can be disabled. */ }
      void session.actions.initialize(owner);
    };
    window.addEventListener('pageshow', onReturn);
    return () => window.removeEventListener('pageshow', onReturn);
  }, [owner, session]);
  const [selectedMedia, setSelectedMedia] = useState<ChatMediaItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [viewer, setViewer] = useState<ChatMediaItem | null>(null);
  const openSavedChat = useCallback(async (id: string) => {
    const before = session.getSnapshot();
    if (before.sending || before.deletingId || before.pinningId) return false;
    setSelectedMedia([]); setViewer(null);
    return openChat(id);
  }, [openChat, session]);
  const imageRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const pickType = useRef<"image" | "video">("image");

  function pick(type: "image" | "video") {
    pickType.current = type;
    const input = type === "image" ? imageRef.current : videoRef.current;
    if (!input) return;
    setPicking(true);
    input.addEventListener("cancel", () => setPicking(false), { once: true });
    input.click();
  }

  function onFiles(files: FileList | null) {
    const type = pickType.current;
    setPicking(false);
    if (!files || files.length === 0) return;
    const picked = Array.from(files);
    void Promise.all(
      picked.map(async (file, index) => {
        const uri = URL.createObjectURL(file);
        const size = await measureFile(type, uri);
        return {
          id: `${file.name}-${file.lastModified}-${Date.now()}-${index}`,
          uri,
          type,
          file, mimeType: file.type, fileName: file.name, fileSize: file.size,
          width: size.width || undefined,
          height: size.height || undefined,
          durationSeconds:size.durationSeconds,
        };
      })
    ).then((next) => {
      setSelectedMedia((current) => {
        const existing = new Set(current.map((item) => item.uri));
        return [...current, ...next.filter((item) => !existing.has(item.uri))];
      });
    });
  }

  function removeMedia(id: string) {
    setSelectedMedia((current) => current.filter((item) => item.id !== id));
  }

  function send(text: string) {
    const sent = session.actions.sendMessage({text,media:selectedMedia});
    if (sent) setSelectedMedia([]);
    return sent;
  }

  function openViewer(item: ChatMediaItem) {
    setViewer(item);
  }

  function closeViewer() {
    setViewer(null);
  }

  return (
    <ChatContext.Provider
      value={{
        initialized: ready && initializedOwner === owner,
        stop,stopping:snapshot.stopping,needsAttachment:!!snapshot.paused?.needsAttachment,paused:!!snapshot.paused && (snapshot.paused.lastMessageId??snapshot.paused.requestId)===snapshot.messages.filter(item=>item.kind==='text'&&item.role==='user').at(-1)?.id,
        refreshMedia,
        pinningId,
        pinError,
        setPinned,
        deletingId,
        deleteError,
        deleteConversation,
        deleteAllConversations,
        deleteUserUploads: async () => { const result = await deleteUserUploads(); setViewer(null); return result; },
        streamingText,
        progressStage,
        failureCode,
        conversations,
        activeId,
        loading,
        listLoading,
        openChat: openSavedChat,
        newChat: () => { newChat(); setSelectedMedia([]); setViewer(null); },
        sending,
        error,
        retry,
        recheck:(requestId,text="Bu kino emas. Qayta tekshir.")=>session.actions.sendMessage({text,recheckOf:requestId}),
        messages,
        selectedMedia,
        picking,
        viewer,
        pick,
        removeMedia,
        send,
        openViewer,
        closeViewer,
      }}
    >
      <input
        ref={imageRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          onFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(event) => {
          onFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const value = useContext(ChatContext);
  if (!value) throw new Error("useChat must be used within ChatProvider");
  return value;
}

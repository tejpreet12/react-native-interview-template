import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import { alertFeed } from "../services/alertFeed";
import { incidentApi } from "../services/incidentApi";
import type {
  Incident,
  LiveAlertEvent,
  SeverityFilter,
} from "../types/incident";

export const BOOKMARKS_STORAGE_KEY = "incident_queue:bookmarks";

interface QueueContextValue {
  incidents: Incident[];
  bookmarkedIds: string[];
  query: string;
  setQuery: (next: string) => void;
  severity: SeverityFilter;
  setSeverity: (next: SeverityFilter) => void;
  bookmarkedOnly: boolean;
  setBookmarkedOnly: (next: boolean) => void;
  isLoading: boolean;
  liveAlertCount: number;
  lastSyncedAt: number;
  bookmarkSaveFailed: boolean;
  toggleBookmark: (id: string) => void;
  refresh: () => void;
}

const QueueContext = createContext<QueueContextValue | null>(null);

export function QueueProvider({ children }: { children: ReactNode }) {
  const [incidents, setIncidents] = useState<Incident[]>(() =>
    incidentApi.getSeedIncidents(),
  );
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<SeverityFilter>("ALL");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [liveAlertCount, setLiveAlertCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => Date.now());
  const [refreshToken, setRefreshToken] = useState(0);
  const [bookmarksLoaded, setBookmarksLoaded] = useState(false);
  const [bookmarkSaveFailed, setBookmarkSaveFailed] = useState(false);


  useEffect(() => {
    AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY)
      .then((raw) => {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          setBookmarkedIds((current) => [...new Set([...parsed, ...current])]);
        }
      })
      .catch(() => {})
      .finally(() => {
        setBookmarksLoaded(true);
      });
  }, []);

  useEffect(() => {
    if (!bookmarksLoaded) {
      return;
    }
    AsyncStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarkedIds))
      .then(() => setBookmarkSaveFailed(false))
      .catch(() => setBookmarkSaveFailed(true));
  }, [bookmarkedIds, bookmarksLoaded]);

  useEffect(() => {
    const controller = new AbortController();

    setIsLoading(true);

    incidentApi
      .searchIncidents(query, { signal: controller.signal })
      .then((results) => {
        setIncidents(results);
        setLastSyncedAt(Date.now());
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [query, refreshToken]);

  const handleIncomingAlert = (event: LiveAlertEvent) => {
    setLiveAlertCount((count) => count + 1);
    setIncidents((current) =>
      current.map((item) =>
        item.id === event.incidentId
          ? {
              ...item,
              alertCount: item.alertCount + (event.deltaAlerts ?? 1),
              status: event.status ?? item.status,
              summary: event.summary ?? item.summary,
              updatedAt: event.timestamp,
            }
          : item,
      ),
    );
  };

  const refresh = () => {
    setRefreshToken((n) => n + 1);
  };

  useEffect(() => {
    const unsubscribe = alertFeed.subscribe((event) =>
      handleIncomingAlert(event),
    );
    alertFeed.start();

    return () => {
      unsubscribe();
      alertFeed.stop();
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        refresh();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const toggleBookmark = useCallback((id: string) => {
    setBookmarkedIds((current) =>
      current.includes(id)
        ? current.filter((existing) => existing !== id)
        : [...current, id],
    );
  }, []);

  return (
    <QueueContext.Provider
      value={{
        incidents,
        bookmarkedIds,
        query,
        setQuery,
        severity,
        setSeverity,
        bookmarkedOnly,
        setBookmarkedOnly,
        isLoading,
        liveAlertCount,
        lastSyncedAt,
        bookmarkSaveFailed,
        toggleBookmark,
        refresh,
      }}
    >
      {children}
    </QueueContext.Provider>
  );
}

export function useQueue(): QueueContextValue {
  const ctx = useContext(QueueContext);
  if (!ctx) {
    throw new Error("useQueue must be used within a QueueProvider");
  }
  return ctx;
}

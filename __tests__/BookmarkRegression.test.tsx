import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { BOOKMARKS_STORAGE_KEY } from '../src/context/QueueContext';
import { IncidentQueueScreen } from '../src/screens/IncidentQueueScreen';
import { alertFeed } from '../src/services/alertFeed';
import { incidentApi } from '../src/services/incidentApi';

async function advanceTimers(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function readStoredBookmarks(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  incidentApi.reset();
  alertFeed.reset();
});

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  alertFeed.reset();
  incidentApi.reset();
  jest.useRealTimers();
});

describe('bookmarks', () => {
  test('keeps every bookmark when Save is tapped quickly on several incidents', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    // Tap three times without waiting in between.
    await act(async () => {
      fireEvent.press(screen.getByTestId('bookmark-button-INC-001'));
      fireEvent.press(screen.getByTestId('bookmark-button-INC-002'));
      fireEvent.press(screen.getByTestId('bookmark-button-INC-003'));
    });
    await advanceTimers(100);

    expect(screen.getByText('Saved (3)')).toBeOnTheScreen();
    expect((await readStoredBookmarks()).sort()).toEqual(['INC-001', 'INC-002', 'INC-003']);
  });

  test('keeps a bookmark tapped while saved bookmarks are still loading', async () => {
    await AsyncStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(['INC-004']));

    // Make the first load slow, so the tap happens before loading finishes.
    jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(JSON.stringify(['INC-004'])), 200);
        }),
    );

    await render(<IncidentQueueScreen />);
    await fireEvent.press(screen.getByTestId('bookmark-button-INC-001'));

    // While loading, the bookmark saved earlier must still be in storage.
    expect(await readStoredBookmarks()).toContain('INC-004');

    await advanceTimers(300);

    expect(screen.getByText('Saved (2)')).toBeOnTheScreen();
    expect((await readStoredBookmarks()).sort()).toEqual(['INC-001', 'INC-004']);
  });

  test('shows a message when saving fails, and hides it after the next save works', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    // Make the next storage write fail, like a full disk would.
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Disk full'));
    await fireEvent.press(screen.getByTestId('bookmark-button-INC-001'));
    await advanceTimers(100);

    expect(screen.getByTestId('bookmark-save-error')).toBeOnTheScreen();
    // The bookmark is still shown, even though it wasn't saved.
    expect(screen.getByText('Saved (1)')).toBeOnTheScreen();

    // The next write works and saves the whole list, including INC-001.
    await fireEvent.press(screen.getByTestId('bookmark-button-INC-002'));
    await advanceTimers(100);

    expect(screen.queryByTestId('bookmark-save-error')).toBeNull();
    expect((await readStoredBookmarks()).sort()).toEqual(['INC-001', 'INC-002']);
  });
});
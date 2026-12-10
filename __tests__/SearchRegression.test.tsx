import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { IncidentQueueScreen } from '../src/screens/IncidentQueueScreen';
import { alertFeed } from '../src/services/alertFeed';
import { incidentApi } from '../src/services/incidentApi';

async function advanceTimers(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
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

describe('search', () => {
  test('a slow response for an older query does not overwrite newer results', async () => {
    incidentApi.setLatencyResolver((query) => (query === 'a' ? 300 : 50));
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    await fireEvent.changeText(screen.getByTestId('search-input'), 'a');
    await advanceTimers(10);
    await fireEvent.changeText(screen.getByTestId('search-input'), 'auth');

    await advanceTimers(500);

    expect(screen.getByTestId('incident-row-INC-002')).toBeOnTheScreen();
    expect(screen.getByTestId('incident-row-INC-003')).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-row-INC-001')).toBeNull();
  });

  test('a failed search does not leave "Searching..." on screen', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    // Make the next search fail like a network error would.
    jest.spyOn(incidentApi, 'searchIncidents').mockRejectedValueOnce(new Error('Network down'));
    await fireEvent.changeText(screen.getByTestId('search-input'), 'auth');
    await advanceTimers(100);

    expect(screen.queryByText('Searching...')).toBeNull();
    // The list from before the failed search is still shown.
    expect(screen.getByTestId('incident-row-INC-001')).toBeOnTheScreen();
  });
});

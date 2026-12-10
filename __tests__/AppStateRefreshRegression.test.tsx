import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { IncidentQueueScreen } from '../src/screens/IncidentQueueScreen';
import { alertFeed } from '../src/services/alertFeed';
import { incidentApi } from '../src/services/incidentApi';

const addEventListenerMock = AppState.addEventListener as jest.Mock;

async function advanceTimers(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function getAppStateHandler(): (state: AppStateStatus) => void {
  const calls = addEventListenerMock.mock.calls;
  return calls[calls.length - 1][1];
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  incidentApi.reset();
  alertFeed.reset();
  addEventListenerMock.mockClear();
});

afterEach(async () => {
  await cleanup();
  alertFeed.reset();
  incidentApi.reset();
  jest.useRealTimers();
});

describe('returning to the app', () => {
  test('keeps the active search and severity filter results', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    await fireEvent.changeText(screen.getByTestId('search-input'), 'auth');
    await fireEvent.press(screen.getByTestId('severity-filter-P1'));
    await advanceTimers(100);
    expect(screen.getByTestId('incident-row-INC-003')).toBeOnTheScreen();

    const onAppStateChange = getAppStateHandler();
    await act(async () => {
      onAppStateChange('background');
      onAppStateChange('active');
    });
    await advanceTimers(100);

    expect(screen.getByTestId('search-input').props.value).toBe('auth');
    expect(screen.getByTestId('incident-row-INC-003')).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-row-INC-001')).toBeNull();
    expect(screen.queryByTestId('incident-row-INC-002')).toBeNull();
  });
});

test('does not subscribe to the alert feed again on each return', async () => {
  const { unmount } = await render(<IncidentQueueScreen />);
  await advanceTimers(100);

  const onAppStateChange = getAppStateHandler();
  await act(async () => {
    onAppStateChange('background');
    onAppStateChange('active');
    onAppStateChange('background');
    onAppStateChange('active');
  });

  expect(alertFeed.getListenerCount()).toBe(1);

  await act(async () => {
    alertFeed.emit({ eventId: 'e1', incidentId: 'INC-001', deltaAlerts: 1, timestamp: Date.now() });
  });
  expect(screen.getByTestId('live-alert-count')).toHaveTextContent('1');

  await unmount();
  expect(alertFeed.getListenerCount()).toBe(0);
});
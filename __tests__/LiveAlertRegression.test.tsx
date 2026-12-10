import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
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

async function sendAlert(incidentId: string, deltaAlerts: number, status?: 'ACK' | 'RESOLVED') {
  await act(async () => {
    alertFeed.emit({ eventId: `test-${Date.now()}`, incidentId, deltaAlerts, status, timestamp: Date.now() });
  });
}

// The "<n> alerts" text inside an incident's row.
function alertCountText(incidentId: string) {
  return within(screen.getByTestId(`incident-row-${incidentId}`)).getByText(/^\d+ alerts$/);
}

async function leaveAndReturnToApp() {
  const calls = addEventListenerMock.mock.calls;
  const onAppStateChange: (state: AppStateStatus) => void = calls[calls.length - 1][1];
  await act(async () => {
    onAppStateChange('background');
    onAppStateChange('active');
  });
  await advanceTimers(100);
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

// INC-001 starts with 14 alerts and status OPEN.
describe('live alerts', () => {
  test('are kept after returning to the app', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    await sendAlert('INC-001', 2, 'ACK');
    expect(alertCountText('INC-001')).toHaveTextContent('16 alerts');

    await leaveAndReturnToApp();

    expect(alertCountText('INC-001')).toHaveTextContent('16 alerts');
    expect(screen.getByTestId('status-badge-INC-001')).toHaveTextContent('ACK');
    expect(screen.getByTestId('live-alert-count')).toHaveTextContent('1');
  });

  test('are kept after a search, including one that arrives while the search is running', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    await sendAlert('INC-001', 2);
    await fireEvent.changeText(screen.getByTestId('search-input'), 'pay');
    await advanceTimers(10);
    // The search for "pay" takes 45 ms, so this alert arrives before its results.
    await sendAlert('INC-001', 3);
    await advanceTimers(100);

    expect(alertCountText('INC-001')).toHaveTextContent('19 alerts');
  });

  test('are not counted twice once the API already includes them', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    await sendAlert('INC-001', 2);
    await advanceTimers(10);
    // The server now has the 2 alerts too, and its copy is newer than the alert.
    incidentApi.patchServerIncident('INC-001', { alertCount: 16, updatedAt: Date.now() });

    await leaveAndReturnToApp();

    expect(alertCountText('INC-001')).toHaveTextContent('16 alerts');
  });
});
